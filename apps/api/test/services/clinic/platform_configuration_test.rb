require "test_helper"

class ClinicPlatformConfigurationTest < ActiveSupport::TestCase
  setup do
    @actor = User.create!(email_address: "omni@test.com", password: SecureRandom.hex(20), admin: true)
    @practice = Clinic::Practice.new(name: "Synthetic Setup Clinic", timezone: "UTC")
    @practice.initial_profile_key = "therapy"
    @practice.save!
    @membership = Clinic::Membership.create!(practice: @practice, user: @actor)
    grant_permissions!(@membership, "appointments.write", "inventory.read", "roles.manage")
    @patient = Clinic::Care::Patient.create!(
      practice: @practice, display_name: "Synthetic Setup Patient", reference: "META-SETUP-001"
    )
  end

  test "new clinics start in draft with only supported setup modules configurable" do
    configuration = @practice.active_configuration_version

    assert configuration.draft?
    assert_equal "therapy", configuration.profile_key
    assert_not configuration.module_enabled?("inventory")
    assert_not @practice.inventory_profiles.exists?
    assert_equal %w[inventory reminders scribe staff_messaging workforce],
      Clinic::Platform::CapabilityRegistry.public_modules.filter_map { |item| item[:key] if item[:configurable] }.sort
    assert Clinic::Platform::CapabilityRegistry.public_modules
      .find { |item| item[:key] == "scheduling" }.fetch(:locked_reason).present?
  end

  test "Omni previews and revises setup then finalizes before operational writes" do
    current = @practice.active_configuration_version
    assert_raises(Clinic::Authorization::Denied) do
      Clinic::Scheduling::BookAppointment.call(
        practice: @practice, actor: @actor, patient: @patient,
        starts_at: Time.utc(2026, 9, 9, 9), ends_at: Time.utc(2026, 9, 9, 10)
      )
    end

    preview = Clinic::Platform::PreviewConfiguration.call(
      practice: @practice,
      actor: @actor,
      profile_key: "therapy",
      module_overrides: { inventory: true, reminders: false },
      expected_configuration_version_id: current.id
    )
    assert_equal({ "inventory" => true, "reminders" => false }, preview.module_overrides)
    assert_equal [ "inventory" ], preview.impact.fetch(:enabled_modules)
    assert_equal [ "reminders" ], preview.impact.fetch(:disabled_modules)
    assert_equal 1, @practice.configuration_versions.count

    revised = Clinic::Platform::ChangeConfiguration.call(
      practice: @practice,
      actor: @actor,
      profile_key: "therapy",
      module_overrides: preview.module_overrides,
      expected_configuration_version_id: current.id,
      reason: "Synthetic setup composition review"
    )
    assert revised.draft?
    assert revised.module_enabled?("inventory")
    assert_not revised.module_enabled?("reminders")
    assert_not @practice.inventory_profiles.exists?

    finalized = Clinic::Platform::FinalizeConfiguration.call(
      practice: @practice,
      actor: @actor,
      expected_configuration_version_id: revised.id,
      reason: "Synthetic clinic setup approved"
    )
    assert finalized.finalized?
    assert_equal revised.modules, finalized.modules
    assert @practice.inventory_profiles.exists?

    appointment = Clinic::Scheduling::BookAppointment.call(
      practice: @practice, actor: @actor, patient: @patient,
      starts_at: Time.utc(2026, 9, 9, 9), ends_at: Time.utc(2026, 9, 9, 10)
    )
    assert_equal finalized.id, appointment.clinic_configuration_version_id
    assert_equal %w[platform.configuration.finalize platform.configuration.revise],
      @practice.audit_events.where(action_code: %w[platform.configuration.revise platform.configuration.finalize])
        .order(:action_code).pluck(:action_code)
  end

  test "setup changes reject stale no-op unauthorized and finalized requests" do
    current = @practice.active_configuration_version
    assert_raises(ActiveRecord::StaleObjectError) do
      Clinic::Platform::ChangeConfiguration.call(
        practice: @practice, actor: @actor, profile_key: "therapy", module_overrides: { inventory: true },
        expected_configuration_version_id: current.id + 10_000, reason: "Synthetic stale request"
      )
    end

    error = assert_raises(ArgumentError) do
      Clinic::Platform::ChangeConfiguration.call(
        practice: @practice, actor: @actor, profile_key: "therapy", module_overrides: {},
        expected_configuration_version_id: current.id, reason: "Synthetic no-op request"
      )
    end
    assert_equal "That clinic setup configuration is already active.", error.message

    ordinary = User.create!(email_address: "platform-admin@example.invalid", password: SecureRandom.hex(20), admin: true)
    Clinic::Membership.create!(practice: @practice, user: ordinary)
    assert_raises(Clinic::Authorization::Denied) do
      Clinic::Platform::PreviewConfiguration.call(
        practice: @practice, actor: ordinary, profile_key: "therapy", module_overrides: { inventory: true },
        expected_configuration_version_id: current.id
      )
    end

    finalized = Clinic::Platform::FinalizeConfiguration.call(
      practice: @practice, actor: @actor, expected_configuration_version_id: current.id,
      reason: "Synthetic setup lock verification"
    )
    assert_raises(Clinic::Platform::ChangeConfiguration::Finalized) do
      Clinic::Platform::ChangeConfiguration.call(
        practice: @practice, actor: @actor, profile_key: "therapy", module_overrides: { inventory: true },
        expected_configuration_version_id: finalized.id, reason: "Synthetic forbidden finalized change"
      )
    end
    assert_raises(ActiveRecord::RecordNotSaved) { current.update!(reason: "Changed history") }
  end

  test "registry rejects locked and dependency-invalid compositions" do
    error = assert_raises(ArgumentError) do
      Clinic::Platform::CapabilityRegistry.compose!(
        profile_key: "therapy", module_overrides: { scheduling: false }
      )
    end
    assert_match(/cannot be changed during setup: scheduling/, error.message)

    invalid_modules = Clinic::Platform::CapabilityRegistry.profile!("therapy").fetch(:modules)
      .merge("scheduling" => false, "reminders" => true)
    assert_not Clinic::Platform::CapabilityRegistry.valid_dependencies?(invalid_modules)
  end
end
