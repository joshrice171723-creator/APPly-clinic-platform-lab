module Clinic
  class ConfigurationVersion < ApplicationRecord
    self.table_name = "clinic_configuration_versions"
    include AppendOnly

    belongs_to :practice, class_name: "Clinic::Practice"
    has_many :appointments, class_name: "Clinic::Appointment",
      foreign_key: :clinic_configuration_version_id, dependent: :restrict_with_error

    validates :version_number, numericality: { only_integer: true, greater_than: 0 },
      uniqueness: { scope: :practice_id }
    validates :profile_key, :registry_version, :reason, presence: true
    validates :lifecycle_state, inclusion: { in: %w[draft finalized] }
    validates :profile_key, inclusion: { in: ->(_record) { Clinic::Platform::CapabilityRegistry::PROFILES.keys } }
    validate :registered_configuration

    def module_enabled?(module_key)
      Clinic::Platform::CapabilityRegistry.enabled?(self, module_key)
    end

    def draft?
      lifecycle_state == "draft"
    end

    def finalized?
      lifecycle_state == "finalized"
    end

    def scheduling_settings
      settings.fetch("scheduling")
    end

    private

    def registered_configuration
      profile = Clinic::Platform::CapabilityRegistry::PROFILES[profile_key]
      return unless profile

      errors.add(:registry_version, "is not supported") unless registry_version == Clinic::Platform::CapabilityRegistry::REGISTRY_VERSION
      unless Clinic::Platform::CapabilityRegistry.valid_configuration?(profile_key: profile_key, modules: modules)
        errors.add(:modules, "must be a supported clinic setup composition")
      end
      errors.add(:settings, "must match the registered clinic profile") unless settings == profile.fetch(:settings)
    end
  end
end
