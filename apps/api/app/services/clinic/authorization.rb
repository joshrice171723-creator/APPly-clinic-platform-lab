module Clinic
  module Authorization
    class Denied < StandardError; end

    def self.authorize!(actor:, practice:, action:, site: nil, subject: nil, any_site: false, at: Current.business_time)
      normalized_action = Ability.normalize_permission(action)
      require_finalized_for_operational_write!(practice: practice, actor: actor, action: normalized_action)
      require_enabled_module!(practice: practice, actor: actor, action: normalized_action)
      rule = Ability.rule_for(normalized_action)
      ability = Ability.new(actor, practice: practice, at: at)
      target = subject || Ability.subjects_for(normalized_action).first
      can_action = Ability.action_for(normalized_action)

      allowed = if subject
        rule && target && can_action && ability.can?(can_action, subject)
      else
        ability.allowed_permission?(normalized_action, site: site, any_site: any_site)
      end
      unless allowed
        AuditRecorder.record!(practice: practice, actor: actor, action_code: normalized_action, outcome: :denied)
        raise Denied, "Your account does not have permission for this clinic action."
      end

      ability.membership
    end

    # Existing broad permissions remain usable by established clients while
    # new roles receive only atomic capabilities. This bridge is explicit at
    # each call site and does not make an atomic capability imply another one.
    def self.authorize_with_legacy!(actor:, practice:, action:, legacy_action:, site: nil, any_site: false, at: Current.business_time)
      normalized = Ability.normalize_permission(action)
      require_finalized_for_operational_write!(practice: practice, actor: actor, action: normalized)
      require_enabled_module!(practice: practice, actor: actor, action: normalized)
      ability = Ability.new(actor, practice: practice, at: at)
      return ability.membership if ability.allowed_permission?(normalized, site: site, any_site: any_site)

      legacy = Ability.normalize_permission(legacy_action)
      return ability.membership if ability.allowed_permission?(legacy, site: site, any_site: any_site)

      AuditRecorder.record!(practice: practice, actor: actor, action_code: normalized, outcome: :denied)
      raise Denied, "Your account does not have permission for this clinic action."
    end

    def self.allowed?(**arguments)
      authorize!(**arguments)
      true
    rescue Denied
      false
    end

    def self.normalize_action(action)
      Ability.normalize_permission(action)
    end

    def self.require_enabled_module!(practice:, actor:, action:)
      module_key = Platform::CapabilityRegistry.module_for(action)
      return if Platform::CapabilityRegistry.enabled?(practice.active_configuration_version, module_key)

      AuditRecorder.record!(practice: practice, actor: actor, action_code: action, outcome: :denied)
      raise Denied, "This capability is not enabled for the clinic's active profile."
    end
    private_class_method :require_enabled_module!

    def self.require_finalized_for_operational_write!(practice:, actor:, action:)
      return unless Platform::CapabilityRegistry.operational_write?(action)
      return if practice.operationally_ready?

      AuditRecorder.record!(practice: practice, actor: actor, action_code: action, outcome: :denied)
      message = if practice.active_configuration_version&.finalized?
        "Clinic implementation readiness is still pending."
      else
        "Clinic setup must be finalized before operational writes are allowed."
      end
      raise Denied, message
    end
    private_class_method :require_finalized_for_operational_write!
  end
end
