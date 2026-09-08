module Clinic
  module Platform
    class FinalizeConfiguration
      def self.call(practice:, actor:, expected_configuration_version_id:, reason:, authority: SetupAuthority)
        raise ArgumentError, "Explain why this clinic setup is ready to finalize." if reason.to_s.strip.blank?

        practice.with_lock do
          locked_actor = authority.authorize_locked!(practice: practice, actor: actor)
          current = practice.active_configuration_version
          PreviewConfiguration.require_draft!(current)
          PreviewConfiguration.require_expected!(practice, current, expected_configuration_version_id)

          configuration = practice.configuration_versions.create!(
            version_number: current.version_number + 1,
            profile_key: current.profile_key,
            registry_version: CapabilityRegistry::REGISTRY_VERSION,
            modules: current.modules,
            settings: current.settings,
            lifecycle_state: "finalized",
            reason: reason.to_s.strip,
            activated_at: Current.business_time,
            activated_by_user_id: locked_actor.id
          )
          practice.update_column(:active_configuration_version_id, configuration.id)
          practice.association(:active_configuration_version).reset
          BootstrapPractice.ensure_inventory_profile!(practice) if configuration.module_enabled?("inventory")
          AuditRecorder.record!(
            practice: practice,
            actor: locked_actor,
            action_code: "platform.configuration.finalize",
            outcome: :committed,
            resource_version_ref: "clinic-configuration:#{configuration.id}:v#{configuration.version_number}"
          )
          configuration
        end
      end
    end
  end
end
