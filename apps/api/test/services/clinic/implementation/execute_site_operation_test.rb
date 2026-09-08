require "test_helper"

class ClinicImplementationExecuteSiteOperationTest < ActiveSupport::TestCase
  setup do
    @actor = User.create!(
      email_address: Development::TestAccounts::PROFILES.fetch("omni").fetch(:email),
      password: SecureRandom.hex(20),
      admin: true
    )
    @practice = create_operational_practice!(name: "Implementation Facility Clinic", timezone: "UTC")
    @target = Clinic::ImplementationTarget.create!(
      practice: @practice,
      provisioned_by: @actor,
      go_live_status: "pending"
    )
    @attributes = {
      code: "MAIN",
      name: "Main Clinic",
      status: "active",
      address_line1: "100 Synthetic Way",
      city: "Example",
      state: "TX",
      postal_code: "75000",
      country: "US",
      operating_hours: [
        { day_of_week: 1, closed: false, open_time: "08:00", close_time: "17:00" }
      ]
    }
  end

  test "commits one create receipt and audit event and replays without duplicates" do
    first = nil
    assert_difference [
      "Clinic::Site.count",
      "Clinic::ImplementationSiteOperationReceipt.count",
      "Clinic::AuditEvent.where(action_code: 'implementation.site.create', outcome: 'committed').count"
    ], 1 do
      first = execute_create("implementation-site-create")
    end

    replay = nil
    assert_no_difference [
      "Clinic::Site.count",
      "Clinic::ImplementationSiteOperationReceipt.count",
      "Clinic::AuditEvent.where(action_code: 'implementation.site.create', outcome: 'committed').count"
    ] do
      replay = execute_create("implementation-site-create")
    end

    assert_not first.replayed
    assert replay.replayed
    assert_equal first.site.id, replay.site.id
    assert_equal first.receipt.id, replay.receipt.id
    assert_equal first.committed_updated_at, replay.committed_updated_at
    assert_equal first.committed_payload, replay.committed_payload
    assert_equal "Main Clinic", replay.committed_payload.fetch("name")
    assert_not @practice.operationally_ready?
    manifest = @practice.audit_events.where(action_code: "implementation.site.create").sole.resource_manifests.sole
    assert_equal "clinic-site:#{first.site.id}:#{first.committed_updated_at.utc.iso8601(6)}",
      manifest.protected_resource_version_ref
  end

  test "same request key rejects changed create intent without another write or audit" do
    execute_create("implementation-site-conflict")

    assert_no_difference [
      "Clinic::Site.count",
      "Clinic::ImplementationSiteOperationReceipt.count",
      "Clinic::AuditEvent.count"
    ] do
      assert_raises(Clinic::Implementation::ExecuteSiteOperation::Conflict) do
        execute_create("implementation-site-conflict", @attributes.merge(name: "Changed Clinic"))
      end
    end
  end

  test "an exact update replays before stale evaluation while a new key rejects stale state" do
    site = execute_create("implementation-site-for-update").site
    expected_updated_at = site.updated_at
    update_arguments = {
      target: @target,
      actor: @actor,
      operation_code: "site.update",
      request_key: "implementation-site-update",
      attributes: { name: "Renamed Clinic" },
      site: site,
      expected_updated_at: expected_updated_at
    }
    first = Clinic::Implementation::ExecuteSiteOperation.call(**update_arguments)

    assert_no_difference [ "Clinic::ImplementationSiteOperationReceipt.count", "Clinic::AuditEvent.count" ] do
      replay = Clinic::Implementation::ExecuteSiteOperation.call(**update_arguments)
      assert replay.replayed
      assert_equal first.receipt.id, replay.receipt.id
    end

    assert_no_difference [ "Clinic::ImplementationSiteOperationReceipt.count", "Clinic::AuditEvent.count" ] do
      assert_raises(ActiveRecord::StaleObjectError) do
        Clinic::Implementation::ExecuteSiteOperation.call(
          **update_arguments.merge(request_key: "implementation-site-stale")
        )
      end
    end
    assert_equal "Renamed Clinic", site.reload.name
  end

  test "changed retry input conflicts before stale evaluation" do
    site = execute_create("implementation-site-changed-retry-create").site
    expected_updated_at = site.updated_at
    arguments = {
      target: @target,
      actor: @actor,
      operation_code: "site.update",
      request_key: "implementation-site-changed-retry",
      attributes: { name: "First Rename" },
      site: site,
      expected_updated_at: expected_updated_at
    }
    Clinic::Implementation::ExecuteSiteOperation.call(**arguments)

    assert_raises(Clinic::Implementation::ExecuteSiteOperation::Conflict) do
      Clinic::Implementation::ExecuteSiteOperation.call(
        **arguments.merge(attributes: { name: "Second Rename" })
      )
    end
    assert_equal "First Rename", site.reload.name
  end

  test "create and update replays retain their committed payload after later valid updates" do
    create_arguments = {
      target: @target,
      actor: @actor,
      operation_code: "site.create",
      request_key: "implementation-site-snapshot-create",
      attributes: @attributes
    }
    created = Clinic::Implementation::ExecuteSiteOperation.call(**create_arguments)
    site = created.site
    first_update_arguments = {
      target: @target,
      actor: @actor,
      operation_code: "site.update",
      request_key: "implementation-site-snapshot-update-a",
      attributes: { name: "First Snapshot Name" },
      site: site,
      expected_updated_at: site.updated_at
    }
    first_update = Clinic::Implementation::ExecuteSiteOperation.call(**first_update_arguments)
    Clinic::Implementation::ExecuteSiteOperation.call(
      **first_update_arguments.merge(
        request_key: "implementation-site-snapshot-update-b",
        attributes: { name: "Current Site Name" },
        expected_updated_at: site.reload.updated_at
      )
    )

    assert_no_difference [ "Clinic::ImplementationSiteOperationReceipt.count", "Clinic::AuditEvent.count" ] do
      create_replay = Clinic::Implementation::ExecuteSiteOperation.call(**create_arguments)
      update_replay = Clinic::Implementation::ExecuteSiteOperation.call(**first_update_arguments)

      assert_equal "Main Clinic", create_replay.committed_payload.fetch("name")
      assert_equal "First Snapshot Name", update_replay.committed_payload.fetch("name")
      assert_equal created.committed_payload, create_replay.committed_payload
      assert_equal first_update.committed_payload, update_replay.committed_payload
      assert_equal "Current Site Name", create_replay.site.reload.name
      assert_equal "Current Site Name", update_replay.site.reload.name
    end
  end

  test "ordinary actors and cross-practice sites cannot create receipts or site changes" do
    ordinary = User.create!(email_address: "ordinary-implementation@example.invalid", password: SecureRandom.hex(20))
    other_practice = create_operational_practice!(name: "Other Facility Clinic", timezone: "UTC")
    other_site = other_practice.sites.create!(code: "OTHER", name: "Other", status: "draft")

    assert_no_difference [ "Clinic::ImplementationSiteOperationReceipt.count", "Clinic::AuditEvent.count" ] do
      assert_raises(Clinic::Authorization::Denied) do
        Clinic::Implementation::ExecuteSiteOperation.call(
          target: @target,
          actor: ordinary,
          operation_code: "site.create",
          request_key: "ordinary-site-attempt",
          attributes: @attributes
        )
      end
    end

    assert_no_difference [ "Clinic::ImplementationSiteOperationReceipt.count", "Clinic::AuditEvent.count" ] do
      assert_raises(ActiveRecord::RecordNotFound) do
        Clinic::Implementation::ExecuteSiteOperation.call(
          target: @target,
          actor: @actor,
          operation_code: "site.update",
          request_key: "cross-practice-site-attempt",
          attributes: { name: "Wrong clinic" },
          site: other_site,
          expected_updated_at: other_site.updated_at
        )
      end
    end
    assert_equal "Other", other_site.reload.name
  end

  test "required audit failure rolls back the facility and receipt" do
    original_record = Clinic::AuditRecorder.method(:record!)
    Clinic::AuditRecorder.define_singleton_method(:record!) do |action_code:, **arguments|
      raise Clinic::AuditRecorder::Unavailable if action_code == "implementation.site.create"

      original_record.call(action_code: action_code, **arguments)
    end

    assert_no_difference [ "Clinic::Site.count", "Clinic::ImplementationSiteOperationReceipt.count" ] do
      assert_raises(Clinic::AuditRecorder::Unavailable) do
        execute_create("implementation-site-audit-failure")
      end
    end
  ensure
    Clinic::AuditRecorder.define_singleton_method(:record!, original_record) if original_record
  end

  private

  def execute_create(request_key, attributes = @attributes)
    Clinic::Implementation::ExecuteSiteOperation.call(
      target: @target,
      actor: @actor,
      operation_code: "site.create",
      request_key: request_key,
      attributes: attributes
    )
  end
end
