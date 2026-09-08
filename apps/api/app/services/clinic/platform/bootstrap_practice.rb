module Clinic
  module Platform
    class BootstrapPractice
      def self.call(practice:, profile_key: "primary_care", lifecycle_state: "draft", reason: "Initial clinic configuration")
        return practice.active_configuration_version if practice.active_configuration_version

        profile = CapabilityRegistry.profile!(profile_key)
        lifecycle_state = lifecycle_state.to_s
        unless lifecycle_state == "draft" ||
            (lifecycle_state == "finalized" && (Rails.env.test? || Rails.env.development?))
          raise ArgumentError, "Only local synthetic builders can create an already-finalized clinic configuration."
        end
        configuration = practice.configuration_versions.create!(
          version_number: 1,
          profile_key: profile_key,
          registry_version: CapabilityRegistry::REGISTRY_VERSION,
          modules: profile.fetch(:modules),
          settings: profile.fetch(:settings),
          lifecycle_state: lifecycle_state,
          reason: reason,
          activated_at: Current.business_time
        )
        practice.update_column(:active_configuration_version_id, configuration.id)
        practice.association(:active_configuration_version).reset
        ensure_inventory_profile!(practice) if configuration.finalized? && configuration.module_enabled?("inventory")
        configuration
      end

      def self.ensure_inventory_profile!(practice)
        return if practice.inventory_profiles.exists?

        practice.inventory_profiles.create!(version: 1, reason: "Inventory module activation baseline")
      end
    end
  end
end
