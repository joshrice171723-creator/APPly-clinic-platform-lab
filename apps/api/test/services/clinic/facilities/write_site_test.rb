require "test_helper"

class ClinicFacilitiesWriteSiteTest < ActiveSupport::TestCase
  setup do
    @practice = create_operational_practice!(name: "Facility Writer Clinic", timezone: "UTC")
    @actor = User.create!(email_address: "facility-writer@example.invalid", password: SecureRandom.hex(20))
    @authorization = lambda do |practice:, actor:, action:|
      raise Clinic::Authorization::Denied unless practice.id == @practice.id && actor.id == @actor.id
      raise Clinic::Authorization::Denied unless action == "facilities.write"

      actor
    end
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
      ],
      hour_exceptions: [
        { date: "2026-12-25", closed: true, reason: "Synthetic closure" }
      ]
    }
  end

  test "creates a practice-scoped site and its hours atomically through explicit authority" do
    site = nil
    assert_difference [ "Clinic::Site.count", "Clinic::SiteOperatingHour.count", "Clinic::SiteHourException.count" ], 1 do
      site = Clinic::Facilities::WriteSite.call(
        practice: @practice,
        actor: @actor,
        authorization: @authorization,
        attributes: @attributes
      )
    end

    assert_equal @practice.id, site.practice_id
    assert_equal "MAIN", site.code
    assert_equal "08:00", site.operating_hours.sole.open_time.strftime("%H:%M")
    assert site.hour_exceptions.sole.closed?
  end

  test "requires the current timestamp and rejects stale updates without changing the site" do
    site = create_site
    stale = site.updated_at - 1.second

    assert_raises(ActiveRecord::StaleObjectError) do
      Clinic::Facilities::WriteSite.call(
        practice: @practice,
        actor: @actor,
        authorization: @authorization,
        site: site,
        expected_updated_at: stale,
        attributes: { name: "Stale name" }
      )
    end

    assert_equal "Main Clinic", site.reload.name
  end

  test "rejects an invalid submitted schedule before changing the site or its hours" do
    site = create_site
    original_timestamp = site.updated_at
    original_hours = site.operating_hours.order(:id).pluck(:day_of_week, :open_time, :close_time)

    assert_raises(ArgumentError) do
      Clinic::Facilities::WriteSite.call(
        practice: @practice,
        actor: @actor,
        authorization: @authorization,
        site: site,
        expected_updated_at: original_timestamp,
        attributes: {
          name: "Should roll back",
          operating_hours: [
            { day_of_week: 2, closed: false, open_time: "09:00", close_time: "09:00" }
          ]
        }
      )
    end

    assert_equal "Main Clinic", site.reload.name
    assert_equal original_hours, site.operating_hours.order(:id).pluck(:day_of_week, :open_time, :close_time)
    assert_equal original_timestamp, site.updated_at
  end

  test "does not write when server authority denies the target" do
    denied = ->(**) { raise Clinic::Authorization::Denied, "Denied" }

    assert_no_difference "Clinic::Site.count" do
      assert_raises(Clinic::Authorization::Denied) do
        Clinic::Facilities::WriteSite.call(
          practice: @practice,
          actor: @actor,
          authorization: denied,
          attributes: "not a facility object"
        )
      end
    end
  end

  private

  def create_site
    Clinic::Facilities::WriteSite.call(
      practice: @practice,
      actor: @actor,
      authorization: @authorization,
      attributes: @attributes
    )
  end
end
