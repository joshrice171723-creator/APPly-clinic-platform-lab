module Clinic
  module Platform
    class ConfigurationPayload
      def self.call(practice:, configuration:, can_manage_setup:)
        {
          schema_version: "meta-clinic-platform-configuration-v2",
          registry_version: CapabilityRegistry::REGISTRY_VERSION,
          practice: { id: practice.id, name: practice.name },
          can_manage_setup: !!can_manage_setup,
          modules: CapabilityRegistry.public_modules,
          available_profiles: CapabilityRegistry.public_profiles(current: configuration),
          active: configuration && active_payload(configuration),
          history: practice.configuration_versions.order(version_number: :desc).limit(10).map do |version|
            history_payload(version, active: version.id == configuration&.id)
          end
        }
      end

      def self.proposal(proposal)
        {
          profile_key: proposal.profile_key,
          module_overrides: proposal.module_overrides,
          modules: proposal.modules,
          settings: proposal.settings,
          impact: proposal.impact
        }
      end

      def self.active_payload(configuration)
        {
          id: configuration.id,
          version_number: configuration.version_number,
          profile_key: configuration.profile_key,
          lifecycle_state: configuration.lifecycle_state,
          module_overrides: CapabilityRegistry.module_overrides(
            profile_key: configuration.profile_key, modules: configuration.modules
          ),
          modules: configuration.modules,
          settings: configuration.settings,
          activated_at: configuration.activated_at&.iso8601(6),
          reason: configuration.reason,
          activated_by_user_id: configuration.activated_by_user_id
        }
      end
      private_class_method :active_payload

      def self.history_payload(version, active:)
        {
          id: version.id,
          version_number: version.version_number,
          profile_key: version.profile_key,
          lifecycle_state: version.lifecycle_state,
          module_overrides: CapabilityRegistry.module_overrides(
            profile_key: version.profile_key, modules: version.modules
          ),
          activated_at: version.activated_at&.iso8601(6),
          reason: version.reason,
          active: active
        }
      end
      private_class_method :history_payload
    end
  end
end
