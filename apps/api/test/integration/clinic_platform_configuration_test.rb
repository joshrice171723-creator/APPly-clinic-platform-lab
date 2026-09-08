require "test_helper"

class ClinicPlatformConfigurationApiTest < ActionDispatch::IntegrationTest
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
      email_address: "omni@test.com",
      password: development_password("omni"),
      admin: true
    )
    @practice = Clinic::Practice.create!(name: "Synthetic Configurable Clinic", timezone: "UTC")
    Clinic::Membership.create!(practice: @practice, user: @omni)
    Development::OmniAccess.switch!(@omni, "administrator")
    login(@omni)
  end

  teardown do
    Rails.env = @previous_rails_environment
    ENV["APP_DEVELOPMENT_LOGIN"] = @previous_development_login
  end

  test "Omni previews saves and finalizes an immutable setup composition" do
    get "/api/clinic/platform_configuration", headers: @headers

    assert_response :success
    payload = response.parsed_body
    assert_equal "meta-clinic-platform-configuration-v2", payload.fetch("schema_version")
    assert payload.fetch("can_manage_setup")
    assert_equal "draft", payload.dig("active", "lifecycle_state")
    assert_equal %w[inventory reminders scribe staff_messaging workforce],
      payload.fetch("modules").filter_map { |item| item.fetch("key") if item.fetch("configurable") }.sort
    current_id = payload.dig("active", "id")

    post "/api/clinic/platform_configuration/preview", params: {
      profile_key: "therapy",
      module_overrides: { inventory: true, reminders: false },
      expected_configuration_version_id: current_id
    }, headers: csrf_headers, as: :json
    assert_response :success
    assert_equal current_id, response.parsed_body.dig("active", "id")
    assert_equal({ "inventory" => true, "reminders" => false },
      response.parsed_body.dig("preview", "module_overrides"))
    assert_equal 1, @practice.configuration_versions.count

    post "/api/clinic/platform_configuration/preview", params: {
      profile_key: "therapy",
      module_overrides: "inventory=true",
      expected_configuration_version_id: current_id
    }, headers: csrf_headers, as: :json
    assert_response :unprocessable_entity
    assert_equal "Module overrides must be an object.", response.parsed_body.fetch("error")

    patch "/api/clinic/platform_configuration", params: {
      profile_key: "therapy",
      module_overrides: { inventory: true, reminders: false },
      expected_configuration_version_id: current_id,
      reason: "Synthetic implementation review"
    }, headers: csrf_headers, as: :json
    assert_response :success
    revised_id = response.parsed_body.dig("active", "id")
    assert_equal "draft", response.parsed_body.dig("active", "lifecycle_state")

    post "/api/clinic/platform_configuration/finalize", params: {
      expected_configuration_version_id: revised_id,
      reason: "Synthetic implementation approval"
    }, headers: csrf_headers, as: :json
    assert_response :success
    finalized_id = response.parsed_body.dig("active", "id")
    assert_equal "finalized", response.parsed_body.dig("active", "lifecycle_state")
    assert_equal [ true, false, false ], response.parsed_body.fetch("history").pluck("active")

    patch "/api/clinic/platform_configuration", params: {
      profile_key: "primary_care",
      module_overrides: {},
      expected_configuration_version_id: finalized_id,
      reason: "Synthetic forbidden finalized change"
    }, headers: csrf_headers, as: :json
    assert_response :unprocessable_entity
    assert_equal "configuration_finalized", response.parsed_body.fetch("code")
  end

  test "ordinary clinic administrator cannot inspect or mutate draft setup" do
    ordinary = User.create!(email_address: "platform-admin@example.invalid", password: @password, admin: true)
    ordinary_practice = Clinic::Practice.create!(name: "Ordinary Draft Clinic", timezone: "UTC")
    membership = Clinic::Membership.create!(practice: ordinary_practice, user: ordinary)
    grant_permissions!(membership, "roles.manage")
    login(ordinary)

    get "/api/clinic/platform_configuration", headers: @headers
    assert_response :forbidden

    assert_no_difference "Clinic::ConfigurationVersion.count" do
      post "/api/clinic/platform_configuration/preview", params: {
        profile_key: "therapy", module_overrides: {},
        expected_configuration_version_id: ordinary_practice.active_configuration_version.id
      }, headers: csrf_headers, as: :json
    end
    assert_response :forbidden

    assert_no_difference "Clinic::ConfigurationVersion.count" do
      patch "/api/clinic/platform_configuration", params: {
        profile_key: "therapy", module_overrides: {},
        expected_configuration_version_id: ordinary_practice.active_configuration_version.id,
        reason: "Synthetic unauthorized setup"
      }, headers: csrf_headers, as: :json
    end
    assert_response :forbidden

    assert_no_difference "Clinic::ConfigurationVersion.count" do
      post "/api/clinic/platform_configuration/finalize", params: {
        expected_configuration_version_id: ordinary_practice.active_configuration_version.id,
        reason: "Synthetic unauthorized finalization"
      }, headers: csrf_headers, as: :json
    end
    assert_response :forbidden
  end

  test "draft clinics reject operational and patient portal writes" do
    post "/api/clinic/appointments", params: {}, headers: csrf_headers, as: :json
    assert_response :forbidden

    patient_user = User.create!(
      email_address: Development::TestAccounts::PROFILES.fetch("patient").fetch(:email),
      password: development_password("patient")
    )
    patient = @practice.patients.create!(display_name: "Synthetic Portal Patient", reference: "META-PORTAL-DRAFT")
    Clinic::PatientPortal::Identity.create!(
      practice: @practice,
      patient: patient,
      user: patient_user,
      status: :active,
      invited_at: 1.hour.ago,
      activated_at: Time.current,
      accepted_terms_version: Clinic::PatientPortal::Identity::TERMS_VERSION,
      accepted_terms_at: Time.current
    )
    login(patient_user)

    post "/api/patient_portal/appointment_requests", params: {
      appointment_request: {
        request_key: SecureRandom.uuid,
        request_kind: "new_booking",
        starts_at: 2.days.from_now.iso8601,
        ends_at: (2.days.from_now + 1.hour).iso8601
      }
    }, headers: csrf_headers, as: :json
    assert_response :forbidden
    assert_equal "clinic_setup_required", response.parsed_body.fetch("code")
  end

  private

  def login(user)
    profile = if Development::TestAccounts.omni?(user)
      "omni"
    elsif Development::TestAccounts.patient?(user)
      "patient"
    end
    if profile
      post "/api/development_session", params: { profile: profile }, headers: csrf_headers, as: :json
    else
      post "/api/session", params: { email_address: user.email_address, password: @password },
        headers: csrf_headers, as: :json
    end
    assert_response :success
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
