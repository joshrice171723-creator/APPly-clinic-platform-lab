module Clinic
  module Platform
    class ChangeConfiguration
      class Finalized < StandardError; end

      def self.call(practice:, actor:, profile_key:, module_overrides:, expected_configuration_version_id:, reason:,
        authority: SetupAuthority)
        raise ArgumentError, "Explain why this clinic configuration is changing." if reason.to_s.strip.blank?

        practice.with_lock do
          locked_actor = authority.authorize_locked!(practice: practice, actor: actor)
          current = practice.active_configuration_version
          PreviewConfiguration.require_draft!(current)
          PreviewConfiguration.require_expected!(practice, current, expected_configuration_version_id)
          proposal = PreviewConfiguration.build(
            current: current,
            profile_key: profile_key,
            module_overrides: module_overrides
          )
          if current.profile_key == proposal.profile_key &&
              current.modules == proposal.modules && current.settings == proposal.settings
            raise ArgumentError, "That clinic setup configuration is already active."
          end

          configuration = practice.configuration_versions.create!(
            version_number: current.version_number + 1,
            profile_key: proposal.profile_key,
            registry_version: CapabilityRegistry::REGISTRY_VERSION,
            modules: proposal.modules,
            settings: proposal.settings,
            lifecycle_state: "draft",
            reason: reason.to_s.strip,
            activated_at: Current.business_time,
            activated_by_user_id: locked_actor.id
          )
          practice.update_column(:active_configuration_version_id, configuration.id)
          practice.association(:active_configuration_version).reset
          AuditRecorder.record!(
            practice: practice,
            actor: locked_actor,
            action_code: "platform.configuration.revise",
            outcome: :committed,
            resource_version_ref: "clinic-configuration:#{configuration.id}:v#{configuration.version_number}"
          )
          configuration
        end
      end
    end
  end
end
