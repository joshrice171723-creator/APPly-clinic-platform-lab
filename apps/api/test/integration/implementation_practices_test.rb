require "test_helper"

class ImplementationPracticesTest < ActionDispatch::IntegrationTest
  setup do
    @previous_rails_environment = Rails.env
    @previous_development_login = ENV["APP_DEVELOPMENT_LOGIN"]
    Rails.env = "development"
    ENV["APP_DEVELOPMENT_LOGIN"] = "1"
    Rails.cache.clear
    host! "localhost:3000"
    @headers = { "Origin" => "http://localhost:3000", "REMOTE_ADDR" => "127.0.0.1" }
    @password = SecureRandom.hex(18)
    @omni = User.create!(
      email_address: Development::TestAccounts::PROFILES.fetch("omni").fetch(:email),
      password: development_password("omni"),
      admin: true
    )
    home = create_operational_practice!(name: "Omni Home Clinic", timezone: "UTC")
    Clinic::Membership.create!(practice: home, user: @omni)
    Development::OmniAccess.switch!(@omni, "administrator")
    login_omni
  end

  teardown do
    Rails.env = @previous_rails_environment
    ENV["APP_DEVELOPMENT_LOGIN"] = @previous_development_login
  end

  test "global Omni provisions only explicit targets and configuration finalization does not release operations" do
    get "/api/session", headers: @headers
    assert_response :success
    assert response.parsed_body.dig("user", "can_access_implementation")

    body = { name: "Implementation Target Clinic", timezone: "UTC", idempotency_key: SecureRandom.uuid }
    assert_difference [ "Clinic::Practice.count", "Clinic::ImplementationTarget.count" ], 1 do
      post "/api/implementation/practices", params: body, headers: csrf_headers, as: :json
    end
    assert_response :created
    target_id = response.parsed_body.dig("practice", "id")
    configuration_id = response.parsed_body.dig("configuration", "active", "id")
    assert_equal "pending", response.parsed_body.fetch("go_live_status")
    assert_equal "draft", response.parsed_body.dig("configuration", "active", "lifecycle_state")
    assert response.parsed_body.dig("configuration", "can_manage_setup")
    target = Clinic::Practice.find(target_id)
    assert_empty target.memberships

    assert_no_difference [ "Clinic::Practice.count", "Clinic::ImplementationTarget.count" ] do
      post "/api/implementation/practices", params: body, headers: csrf_headers, as: :json
    end
    assert_response :success
    assert_equal target_id, response.parsed_body.dig("practice", "id")

    post "/api/implementation/practices", params: body.merge(name: "Changed Target"),
      headers: csrf_headers, as: :json
    assert_response :conflict
    assert_equal "idempotency_conflict", response.parsed_body.fetch("code")

    get "/api/implementation/practices", headers: @headers
    assert_response :success
    assert_equal [ target_id ], response.parsed_body.fetch("practices").pluck("id")

    post "/api/implementation/practices/#{target_id}/configuration/preview", params: {
      profile_key: "therapy",
      module_overrides: { inventory: true, reminders: false },
      expected_configuration_version_id: configuration_id
    }, headers: csrf_headers, as: :json
    assert_response :success
    assert_equal configuration_id, response.parsed_body.dig("active", "id")

    patch "/api/implementation/practices/#{target_id}/configuration", params: {
      profile_key: "therapy",
      module_overrides: { inventory: true, reminders: false },
      expected_configuration_version_id: configuration_id,
      reason: "Synthetic implementation configuration"
    }, headers: csrf_headers, as: :json
    assert_response :success
    revised_id = response.parsed_body.dig("active", "id")

    post "/api/implementation/practices/#{target_id}/configuration/finalize", params: {
      expected_configuration_version_id: revised_id,
      reason: "Synthetic configuration finalization"
    }, headers: csrf_headers, as: :json
    assert_response :success
    assert_equal "finalized", response.parsed_body.dig("active", "lifecycle_state")
    assert_not response.parsed_body.fetch("can_manage_setup")
    assert_not target.reload.operationally_ready?

    staff = User.create!(email_address: "implementation-staff@example.invalid", password: @password)
    membership = target.memberships.create!(user: staff)
    grant_permissions!(membership, "appointments.book")
    assert_raises(Clinic::Authorization::Denied) do
      Clinic::Authorization.authorize!(
        actor: staff, practice: target, action: "appointments.book", any_site: true
      )
    end
    login_member(staff)
    post "/api/clinic/appointments", params: {}, headers: csrf_headers, as: :json
    assert_response :forbidden
    assert_equal "clinic_not_operationally_ready", response.parsed_body.fetch("code")

    patient_user = User.create!(
      email_address: Development::TestAccounts::PROFILES.fetch("patient").fetch(:email),
      password: development_password("patient")
    )
    patient = target.patients.create!(display_name: "Pending Readiness Patient", reference: "META-PENDING-PORTAL")
    Clinic::PatientPortal::Identity.create!(
      practice: target,
      patient: patient,
      user: patient_user,
      status: :active,
      invited_at: 1.hour.ago,
      activated_at: Time.current,
      accepted_terms_version: Clinic::PatientPortal::Identity::TERMS_VERSION,
      accepted_terms_at: Time.current
    )
    login_patient
    post "/api/patient_portal/appointment_requests", params: {
      appointment_request: {
        request_key: SecureRandom.uuid,
        request_kind: "new_booking",
        starts_at: 2.days.from_now.iso8601,
        ends_at: (2.days.from_now + 1.hour).iso8601
      }
    }, headers: csrf_headers, as: :json
    assert_response :forbidden
    assert_equal "clinic_not_operationally_ready", response.parsed_body.fetch("code")
  end

  test "ordinary users are denied and non-provisioned practices are not addressable" do
    ordinary = User.create!(email_address: "implementation-admin@example.invalid", password: @password, admin: true)
    login_member(ordinary)
    get "/api/implementation/practices", headers: @headers
    assert_response :forbidden

    login_omni
    non_target = create_operational_practice!(name: "Existing Non-target Clinic", timezone: "UTC")
    get "/api/implementation/practices/#{non_target.id}", headers: @headers
    assert_response :not_found
  end

  test "Omni configures target locations after module finalization with exact replay and stale protection" do
    target = provision_target("Location Setup Target")
    practice = target.practice

    get "/api/implementation/practices/#{practice.id}/sites", headers: @headers
    assert_response :unprocessable_entity
    assert_equal "configuration_not_finalized", response.parsed_body.fetch("code")

    finalize_target(target)
    get "/api/implementation/practices/#{practice.id}/sites", headers: @headers
    assert_response :success
    assert_equal practice.id, response.parsed_body.dig("practice", "id")
    assert_equal "finalized", response.parsed_body.dig("configuration", "lifecycle_state")
    assert_equal "pending", response.parsed_body.fetch("go_live_status")
    assert_empty response.parsed_body.fetch("sites")

    create_body = {
      idempotency_key: "implementation-location-create",
      site: {
        code: "MAIN",
        name: "Main Location",
        status: "active",
        address_line1: "100 Synthetic Way",
        city: "Example",
        state: "TX",
        postal_code: "75000",
        country: "US",
        operating_hours: [
          { day_of_week: 1, closed: false, open_time: "08:00", close_time: "17:00" }
        ],
        hour_exceptions: []
      }
    }
    assert_difference [
      "Clinic::Site.count",
      "Clinic::ImplementationSiteOperationReceipt.count",
      "Clinic::AuditEvent.where(action_code: 'implementation.site.create').count"
    ], 1 do
      post "/api/implementation/practices/#{practice.id}/sites", params: create_body,
        headers: csrf_headers, as: :json
    end
    assert_response :created
    created = response.parsed_body
    site_id = created.dig("site", "id")
    original_updated_at = created.dig("site", "updated_at")
    assert_equal false, created.fetch("replayed")
    assert_equal "Main Location", created.dig("site", "name")
    assert_equal practice.id, created.dig("practice", "id")
    assert_equal "pending", created.fetch("go_live_status")

    assert_no_difference [
      "Clinic::Site.count",
      "Clinic::ImplementationSiteOperationReceipt.count",
      "Clinic::AuditEvent.count"
    ] do
      post "/api/implementation/practices/#{practice.id}/sites", params: create_body,
        headers: csrf_headers, as: :json
    end
    assert_response :success
    assert_equal true, response.parsed_body.fetch("replayed")
    assert_equal site_id, response.parsed_body.dig("site", "id")
    assert_equal created.fetch("site"), response.parsed_body.fetch("site")

    post "/api/implementation/practices/#{practice.id}/sites",
      params: create_body.deep_merge(site: { name: "Changed retry" }), headers: csrf_headers, as: :json
    assert_response :conflict
    assert_equal "idempotency_conflict", response.parsed_body.fetch("code")

    patch_body = {
      idempotency_key: "implementation-location-update",
      expected_updated_at: original_updated_at,
      site: create_body.fetch(:site).merge(name: "Renamed Location")
    }
    assert_difference [
      "Clinic::ImplementationSiteOperationReceipt.count",
      "Clinic::AuditEvent.where(action_code: 'implementation.site.update').count"
    ], 1 do
      patch "/api/implementation/practices/#{practice.id}/sites/#{site_id}", params: patch_body,
        headers: csrf_headers, as: :json
    end
    assert_response :success
    updated_at = response.parsed_body.dig("site", "updated_at")
    assert_equal false, response.parsed_body.fetch("replayed")
    assert_operator Time.iso8601(updated_at), :>, Time.iso8601(original_updated_at)

    assert_no_difference [ "Clinic::ImplementationSiteOperationReceipt.count", "Clinic::AuditEvent.count" ] do
      patch "/api/implementation/practices/#{practice.id}/sites/#{site_id}", params: patch_body,
        headers: csrf_headers, as: :json
    end
    assert_response :success
    assert_equal true, response.parsed_body.fetch("replayed")
    assert_equal updated_at, response.parsed_body.dig("site", "updated_at")

    patch "/api/implementation/practices/#{practice.id}/sites/#{site_id}",
      params: patch_body.merge(idempotency_key: "implementation-location-stale"),
      headers: csrf_headers, as: :json
    assert_response :conflict
    assert_equal "stale_record", response.parsed_body.fetch("code")
    assert_not practice.reload.operationally_ready?
  end

  test "implementation locations reject ordinary users strict-root extras and sites outside the target" do
    target = provision_target("Location Boundary Target")
    finalize_target(target)
    practice = target.practice

    ordinary = User.create!(email_address: "implementation-location-admin@example.invalid", password: @password, admin: true)
    login_member(ordinary)
    get "/api/implementation/practices/#{practice.id}/sites", headers: @headers
    assert_response :forbidden
    post "/api/implementation/practices/#{practice.id}/sites", params: {}, headers: csrf_headers, as: :json
    assert_response :forbidden

    login_omni
    assert_no_difference "Clinic::Site.count" do
      post "/api/implementation/practices/#{practice.id}/sites", params: {
        idempotency_key: "implementation-location-extra",
        site: { code: "EXTRA", name: "Extra", status: "draft" },
        actor_user_id: @omni.id
      }, headers: csrf_headers, as: :json
    end
    assert_response :unprocessable_entity
    assert_equal "invalid_request", response.parsed_body.fetch("code")

    non_target = create_operational_practice!(name: "Non-target Location Clinic", timezone: "UTC")
    foreign_site = non_target.sites.create!(code: "OTHER", name: "Other", status: "draft")
    get "/api/implementation/practices/#{non_target.id}/sites", headers: @headers
    assert_response :not_found
    patch "/api/implementation/practices/#{practice.id}/sites/#{foreign_site.id}", params: {
      idempotency_key: "implementation-location-wrong-site",
      expected_updated_at: foreign_site.updated_at.iso8601(6),
      site: { name: "Wrong target" }
    }, headers: csrf_headers, as: :json
    assert_response :not_found
    assert_equal "Other", foreign_site.reload.name
  end

  private

  def login_omni
    post "/api/development_session", params: { profile: "omni" }, headers: csrf_headers, as: :json
    assert_response :success
  end

  def login_member(user)
    post "/api/session", params: { email_address: user.email_address, password: @password },
      headers: csrf_headers, as: :json
    assert_response :success
  end

  def login_patient
    post "/api/development_session", params: { profile: "patient" }, headers: csrf_headers, as: :json
    assert_response :success
  end

  def provision_target(name)
    Clinic::Implementation::ProvisionPractice.call(
      actor: @omni,
      name: name,
      timezone: "UTC",
      idempotency_key: SecureRandom.uuid
    ).target
  end

  def finalize_target(target)
    practice = target.practice
    Clinic::Platform::FinalizeConfiguration.call(
      practice: practice,
      actor: @omni,
      authority: Clinic::Implementation::Authority,
      expected_configuration_version_id: practice.active_configuration_version_id,
      reason: "Synthetic module setup completed before location configuration"
    )
    target.reload
  end

  def development_password(profile)
    Rails.application.key_generator
      .generate_key("meta_clinic/local-test-account/v1/#{profile}", 32).unpack1("H*")
  end

  def csrf_headers
    get "/api/csrf", headers: @headers
    @headers.merge("X-CSRF-Token" => response.parsed_body.fetch("csrf_token"))
  end
end
