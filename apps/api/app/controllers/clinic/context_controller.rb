module Clinic
  class ContextController < ApiController
    def show
      sites = context_sites.order(:code, :id)
      current_site = sites.find_by(id: session[:clinic_site_id])
      session.delete(:clinic_site_id) if session[:clinic_site_id].present? && current_site.nil?
      if current_site.nil? && sites.one?
        current_site = sites.first
        session[:clinic_site_id] = current_site.id
      end

      render json: {
        schema_version: "clinic-context-v1",
        user_id: current_user.id,
        practice: { id: current_practice.id, name: current_practice.name, timezone: current_practice.timezone },
        membership_id: clinic_membership.id,
        current_clinician_profile_id: current_clinician_profile&.id&.to_s,
        credentials: current_credential_types,
        policy_version: "clinic-authorization-v1",
        platform: platform_context,
        capabilities: {
          workforce_self: workforce_employment.present?,
          workforce_admin: allowed?("workforce.admin"),
          workforce_settings: allowed?("workforce.settings"),
          workforce_badges: allowed?("workforce.badges"),
          workforce_timecards_read: allowed?("workforce.timecards.read"),
          workforce_timecards_review: allowed?("workforce.timecards.review"),
          workforce_timecards_approve: allowed?("workforce.timecards.approve"),
          workforce_schedule_read: allowed?("workforce.schedule.read"),
          workforce_schedule_manage: allowed?("workforce.schedule.manage"),
          workforce_schedule_publish: allowed?("workforce.schedule.publish"),
          workforce_requests_review: allowed?("workforce.requests.review"),
          workforce_payroll_configure: allowed?("workforce.payroll.configure"),
          workforce_payroll_export: allowed?("workforce.payroll.export"),
          patients: allowed?("patients.read"),
          patient_identity_read: allowed?("patients.identity.read"),
          patients_write: allowed?("patients.write"),
          staff: allowed?("staff.read"),
          staff_write: allowed?("staff.write"),
          facilities_read: allowed?("facilities.read") || allowed?("appointments.book"),
          facilities_write: allowed?("facilities.write") || allowed?("appointments.write"),
          inventory: allowed?("inventory.read"),
          appointments: allowed?("appointments.write"),
          appointments_read: allowed?("appointments.read"),
          appointments_book: allowed?("appointments.book"),
          appointments_status_transition: allowed?("appointments.status_transition"),
          encounters: allowed?("encounters.write"),
          encounters_assign_provider: allowed?("encounters.assign_provider"),
          notes_read: allowed?("notes.read"),
          notes_sign: allowed?("notes.sign"),
          observations_write: allowed?("observations.write"),
          notes_write: allowed?("notes.write"),
          documents: allowed?("documents.read"),
          messages: allowed?("messages.write"),
          staff_messaging_read: allowed?("staff_messaging.read"),
          staff_messaging_send: allowed?("staff_messaging.send"),
          staff_messaging_create_conversation: allowed?("staff_messaging.create_conversation"),
          staff_messaging_acknowledge: allowed?("staff_messaging.acknowledge"),
          staff_messaging_transition: allowed?("staff_messaging.transition"),
          staff_messaging_escalate: allowed?("staff_messaging.escalate"),
          reminders: allowed?("reminders.read"),
          reminders_write: allowed?("reminders.write"),
          scribe_read: allowed?("scribe.read"),
          scribe_write: allowed?("scribe.write"),
          scribe_approve: allowed?("scribe.approve"),
          scribe_export: allowed?("scribe.export"),
          scribe_delete: allowed?("scribe.delete"),
          billing: allowed?("billing.read") || allowed?("billing.write"),
          billing_read: allowed?("billing.read") || allowed?("billing.write"),
          subscription_catalog_read: allowed?("subscription_catalog.read"),
          billing_invoice_draft: allowed?("billing.invoice_draft"),
          billing_invoice_post: allowed?("billing.invoice_post"),
          billing_payment_record: allowed?("billing.payment_record"),
          billing_cash_reconcile: allowed?("billing.cash_reconcile"),
          billing_catalog_manage: allowed?("billing.catalog.manage"),
          roles: allowed?("roles.manage")
        },
        current_site: current_site && FacilitySerializer.site(current_site),
        sites: sites.map { |site| FacilitySerializer.site(site) }
      }
    end

    def update
      site = context_sites.find(requested_id!(params[:site_id], :site_id))
      session[:clinic_site_id] = site.id
      render json: { current_site: FacilitySerializer.site(site) }
    end

    private

    def context_sites
      sites = accessible_clinic_sites
      if Ability::PERMISSION_RULES.keys.grep(/\Aworkforce\./).any? { |permission| current_ability.allowed_permission?(permission) }
        sites = current_practice.sites
      end
      if workforce_employment
        assigned_ids = workforce_employment.employment_sites.active.effective_at(Current.business_time).select(:site_id)
        sites = current_practice.sites.where(id: sites.select(:id)).or(current_practice.sites.where(id: assigned_ids))
      end
      sites
    end

    def workforce_employment
      return @workforce_employment if defined?(@workforce_employment)
      return nil unless defined?(Clinic::Workforce::Employment) && Clinic::Workforce::Employment.table_exists?

      employee = Clinic::Workforce::Employment.find_by(practice_id: current_practice.id, membership_id: clinic_membership.id)
      @workforce_employment = employee if employee&.active_for_work?
    end

    def allowed?(action)
      Clinic::Authorization.allowed?(actor: current_user, practice: current_practice, action: action, any_site: true)
    end

    def current_credential_types
      profile = current_clinician_profile
      return [] unless profile

      profile.credentials.map(&:credential_type).uniq.sort
    end

    def platform_context
      configuration = current_practice.active_configuration_version
      return nil unless configuration

      {
        registry_version: configuration.registry_version,
        configuration_version_id: configuration.id,
        version_number: configuration.version_number,
        profile_key: configuration.profile_key,
        lifecycle_state: configuration.lifecycle_state,
        setup_required: configuration.draft?,
        can_manage_setup: Platform::SetupAuthority.can_manage?(
          practice: current_practice, actor: current_user
        ),
        modules: configuration.modules,
        scheduling_policy: configuration.scheduling_settings
      }
    end

    def current_clinician_profile
      @current_clinician_profile ||= current_practice.clinician_profiles.find_by(membership: clinic_membership)
    end
  end
end
