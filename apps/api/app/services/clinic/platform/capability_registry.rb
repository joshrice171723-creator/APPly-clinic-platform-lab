module Clinic
  module Platform
    class CapabilityRegistry
      REGISTRY_VERSION = "meta-clinic-capabilities-v1"

      MODULES = %w[
        patient_registry scheduling encounters billing memberships patient_portal
        inventory documents reminders staff_messaging scribe workforce reporting
      ].freeze

      MODULE_CATALOG = {
        "patient_registry" => {
          name: "Patient registry",
          description: "Tenant-owned patient identities and demographic records."
        },
        "scheduling" => {
          name: "Scheduling",
          description: "Appointments, visit types, rooms, clinicians and conflict checks."
        },
        "encounters" => {
          name: "Encounters and notes",
          description: "Encounter records, observations and versioned notes."
        },
        "billing" => {
          name: "Billing",
          description: "Invoices, payments, receipts and reconciliation records."
        },
        "memberships" => {
          name: "Memberships and packages",
          description: "Versioned catalogs, agreements and package entitlements."
        },
        "patient_portal" => {
          name: "Patient portal",
          description: "Patient-authorized requests, confirmations and account workflows."
        },
        "inventory" => {
          name: "Inventory",
          description: "Catalog, purchasing, lots, locations, counts and stock evidence."
        },
        "documents" => {
          name: "Documents",
          description: "Tenant-scoped document metadata and protected access."
        },
        "reminders" => {
          name: "Reminders",
          description: "Appointment reminder intent, consent and recovery workflows."
        },
        "staff_messaging" => {
          name: "Staff messaging",
          description: "Internal conversations, requests and delivery outboxes."
        },
        "scribe" => {
          name: "Scribe workspace",
          description: "Encounter-linked recording and review workflow boundaries."
        },
        "workforce" => {
          name: "Workforce",
          description: "Employment, timecards, schedules, requests and payroll exports."
        },
        "reporting" => {
          name: "Reporting",
          description: "Authorized operational projections and bounded exports."
        }
      }.freeze

      CONFIGURABLE_MODULES = %w[inventory reminders staff_messaging scribe workforce].freeze
      DRAFT_ALLOWED_MUTATIONS = %w[facilities.write roles.manage].freeze
      LOCKED_REASONS = {
        "patient_registry" => "Patient registry is mandatory platform authority.",
        "scheduling" => "Scheduling remains locked until patient-portal request and cross-domain read paths share one module gate.",
        "encounters" => "Encounters remain locked until encounter, note, observation, and clinical-history reads share one module gate.",
        "billing" => "Billing remains locked until processor-event and payment recovery paths share one module gate.",
        "memberships" => "Memberships remain locked until subscription catalog, agreement, and payment paths share one module gate.",
        "patient_portal" => "Patient portal remains locked until patient identity and portal request lifecycles share one module gate.",
        "documents" => "Documents remain locked until the complete write lifecycle has a distinct module action contract.",
        "reporting" => "Reporting remains locked until a concrete route and authorization contract exists."
      }.freeze

      ACTION_MODULES = {
        "patients" => "patient_registry",
        "appointments" => "scheduling",
        "encounters" => "encounters",
        "notes" => "encounters",
        "observations" => "encounters",
        "billing" => "billing",
        "subscription_catalog" => "memberships",
        "inventory" => "inventory",
        "procurement" => "inventory",
        "recall" => "inventory",
        "controlled" => "inventory",
        "documents" => "documents",
        "reminders" => "reminders",
        "messages" => "staff_messaging",
        "staff_messaging" => "staff_messaging",
        "scribe" => "scribe",
        "workforce" => "workforce"
      }.freeze

      DEPENDENCIES = {
        "scheduling" => %w[patient_registry],
        "encounters" => %w[patient_registry],
        "billing" => %w[patient_registry],
        "memberships" => %w[patient_registry billing],
        "patient_portal" => %w[patient_registry],
        "documents" => %w[patient_registry],
        "reminders" => %w[patient_registry scheduling],
        "scribe" => %w[encounters],
        "reporting" => %w[patient_registry]
      }.freeze

      PROFILES = {
        "primary_care" => {
          name: "Primary / cash-pay medical",
          summary: "Broad shared-clinic foundation with inventory and flexible appointment lengths.",
          modules: MODULES.index_with(true),
          settings: {
            "scheduling" => {
              "policy_key" => "primary-care-standard",
              "policy_version" => 1,
              "minimum_duration_minutes" => 10,
              "maximum_duration_minutes" => 180,
              "room_mode" => "optional"
            }
          }
        },
        "therapy" => {
          name: "Therapy / behavioral health",
          summary: "Longer appointment foundation with inventory intentionally unavailable.",
          modules: MODULES.index_with(true).merge("inventory" => false),
          settings: {
            "scheduling" => {
              "policy_key" => "therapy-standard",
              "policy_version" => 1,
              "minimum_duration_minutes" => 45,
              "maximum_duration_minutes" => 120,
              "room_mode" => "optional"
            }
          }
        }
      }.freeze

      def self.profile!(key)
        PROFILES.fetch(key.to_s) { raise ArgumentError, "Unknown clinic profile." }
      end

      def self.module_for(action)
        ACTION_MODULES[action.to_s.split(".").first]
      end

      def self.enabled?(configuration, module_key)
        return true if module_key.nil?

        configuration&.modules&.fetch(module_key.to_s, false) == true
      end

      def self.public_profiles(current: nil)
        PROFILES.map do |key, value|
          modules = value.fetch(:modules)
          settings = value.fetch(:settings)
          {
            key: key,
            name: value.fetch(:name),
            summary: value.fetch(:summary),
            modules: modules,
            settings: settings,
            impact: transition_impact(current: current, target_modules: modules, target_settings: settings)
          }
        end
      end

      def self.public_modules
        MODULE_CATALOG.map do |key, value|
          configurable = CONFIGURABLE_MODULES.include?(key)
          value.merge(
            key: key,
            dependencies: DEPENDENCIES.fetch(key, []),
            configurable: configurable,
            locked_reason: configurable ? nil : LOCKED_REASONS.fetch(key)
          )
        end
      end

      def self.compose!(profile_key:, module_overrides:)
        profile = profile!(profile_key)
        overrides = normalize_overrides(module_overrides)
        modules = profile.fetch(:modules).merge(overrides)
        violations = dependency_violations(modules)
        unless violations.empty?
          detail = violations.map { |entry| "#{entry.fetch(:module_key)} requires #{entry.fetch(:dependency)}" }.join(", ")
          raise ArgumentError, "The selected modules have unmet dependencies: #{detail}."
        end

        {
          profile_key: profile_key.to_s,
          modules: modules,
          settings: profile.fetch(:settings),
          module_overrides: overrides
        }
      end

      def self.module_overrides(profile_key:, modules:)
        baseline = profile!(profile_key).fetch(:modules)
        CONFIGURABLE_MODULES.each_with_object({}) do |key, overrides|
          overrides[key] = modules.fetch(key) if modules[key] != baseline.fetch(key)
        end
      end

      def self.transition_impact(current:, target_modules:, target_settings:)
        current_modules = current&.modules || {}
        enabled = MODULES.select { |key| current_modules[key] != true && target_modules[key] == true }
        disabled = MODULES.select { |key| current_modules[key] == true && target_modules[key] != true }
        {
          enabled_modules: enabled,
          disabled_modules: disabled,
          scheduling_policy_changed: current.present? && current.settings["scheduling"] != target_settings["scheduling"],
          preserves_existing_records: true
        }
      end

      def self.valid_dependencies?(modules)
        dependency_violations(modules).empty?
      end

      def self.operational_write?(action)
        permission = Ability.normalize_permission(action)
        return false if DRAFT_ALLOWED_MUTATIONS.include?(permission)
        return false if permission.end_with?(".read")

        rule = Ability.rule_for(permission)
        rule.present? && rule.fetch(:action) != :read
      end

      def self.valid_configuration?(profile_key:, modules:)
        profile = profile!(profile_key)
        return false unless modules.is_a?(Hash) && modules.keys.sort == MODULES.sort
        return false unless modules.values.all? { |value| value == true || value == false }
        return false unless valid_dependencies?(modules)

        baseline = profile.fetch(:modules)
        modules.all? { |key, value| CONFIGURABLE_MODULES.include?(key) || value == baseline.fetch(key) }
      end

      def self.dependency_violations(modules)
        DEPENDENCIES.flat_map do |module_key, dependencies|
          next [] unless modules[module_key] == true

          dependencies.filter_map do |dependency|
            { module_key: module_key, dependency: dependency } unless modules[dependency] == true
          end
        end
      end

      def self.normalize_overrides(value)
        overrides = value.nil? ? {} : value.to_h.stringify_keys
        unknown = overrides.keys - CONFIGURABLE_MODULES
        unless unknown.empty?
          raise ArgumentError, "These modules cannot be changed during setup: #{unknown.sort.join(', ')}."
        end
        invalid = overrides.reject { |_key, enabled| enabled == true || enabled == false }.keys
        unless invalid.empty?
          raise ArgumentError, "Module overrides must use true or false values."
        end

        overrides
      end
      private_class_method :normalize_overrides
    end
  end
end
