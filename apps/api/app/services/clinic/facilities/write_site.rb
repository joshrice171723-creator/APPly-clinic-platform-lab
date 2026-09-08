module Clinic
  module Facilities
    class WriteSite
      ACTION = "facilities.write"
      FIELDS = %i[
        code name status timezone_override address_line1 address_line2 city state postal_code country
        phone contact_name contact_email operating_hours hour_exceptions
      ].freeze
      HOUR_FIELDS = %i[day_of_week closed open_time close_time].freeze
      EXCEPTION_FIELDS = %i[date closed open_time close_time reason].freeze
      STATUSES = %w[draft active temporarily_closed retired].freeze
      OPTIONAL_FIELDS = {
        timezone_override: 80,
        address_line1: 120,
        address_line2: 120,
        city: 120,
        state: 120,
        postal_code: 30,
        phone: 40,
        contact_name: 120,
        contact_email: 320
      }.freeze

      def self.call(practice:, actor:, authorization:, attributes:, site: nil, expected_updated_at: nil)
        new(
          practice: practice,
          actor: actor,
          authorization: authorization,
          attributes: attributes,
          site: site,
          expected_updated_at: expected_updated_at
        ).call
      end

      def initialize(practice:, actor:, authorization:, attributes:, site:, expected_updated_at:)
        @practice = practice
        @actor = actor
        @authorization = authorization
        @raw_attributes = attributes
        @site = site
        @expected_updated_at = expected_updated_at
      end

      def call
        validate_invocation!
        ApplicationRecord.transaction do
          practice = Clinic::Practice.lock.find(@practice.id)
          authorized_actor = @authorization.call(practice: practice, actor: @actor, action: ACTION)
          raise Clinic::Authorization::Denied, "Facility setup was not authorized." unless authorized_actor

          @attributes = normalize_hash(@raw_attributes, field: :site)
          validate_input_contract!
          operating_hours = operating_hour_rows if @attributes.key?(:operating_hours)
          hour_exceptions = hour_exception_rows if @attributes.key?(:hour_exceptions)
          site = @site ? locked_site(practice) : practice.sites.new
          require_expected_version!(site) if @site
          site.assign_attributes(site_attributes(site))
          site.save!
          replace_operating_hours(site, practice, operating_hours) if operating_hours
          replace_hour_exceptions(site, practice, hour_exceptions) if hour_exceptions
          site.touch if @site && (@attributes.key?(:operating_hours) || @attributes.key?(:hour_exceptions))
          site.reload
        end
      end

      private

      def validate_invocation!
        unless @practice.is_a?(Clinic::Practice) && @practice.persisted?
          raise ArgumentError, "A persisted clinic practice is required."
        end
        raise ArgumentError, "An authenticated facility actor is required." unless @actor.is_a?(User) && @actor.persisted?
        raise ArgumentError, "A server authorization callback is required." unless @authorization.respond_to?(:call)
      end

      def validate_input_contract!
        if @site && (!@site.is_a?(Clinic::Site) || !@site.persisted? || @site.practice_id != @practice.id)
          raise ActiveRecord::RecordNotFound, "The facility is not available in this practice."
        end
        if @site.nil? && !@expected_updated_at.nil?
          raise ArgumentError, "A new facility cannot include an expected update timestamp."
        end

        unknown = @attributes.keys - FIELDS
        raise ArgumentError, "#{unknown.first} is not a supported facility field." if unknown.any?
        validate_array!(:operating_hours) if @attributes.key?(:operating_hours)
        validate_array!(:hour_exceptions) if @attributes.key?(:hour_exceptions)
      end

      def locked_site(practice)
        practice.sites.lock.find(@site.id)
      end

      def require_expected_version!(site)
        expected = timestamp!(@expected_updated_at, field: :expected_updated_at)
        return if site.updated_at == expected

        raise ActiveRecord::StaleObjectError.new(site, "update facility")
      end

      def site_attributes(existing)
        attributes = {}
        attributes[:code] = if existing.persisted? && !@attributes.key?(:code)
          existing.code
        else
          required_string!(@attributes[:code], field: :code, maximum: 80)
        end
        attributes[:name] = if existing.persisted? && !@attributes.key?(:name)
          existing.name
        else
          required_string!(@attributes[:name], field: :name, maximum: 120)
        end
        attributes[:status] = if existing.persisted? && !@attributes.key?(:status)
          existing.status
        else
          enum!(@attributes[:status].presence || "draft", field: :status, allowed: STATUSES)
        end

        OPTIONAL_FIELDS.each do |field, maximum|
          next if existing.persisted? && !@attributes.key?(field)

          attributes[field] = optional_string(@attributes[field], field: field, maximum: maximum)
        end
        if !existing.persisted? || @attributes.key?(:country)
          attributes[:country] = optional_string(@attributes[:country], field: :country, maximum: 2)&.upcase || "US"
        end

        effective_address = %i[address_line1 city state postal_code country].to_h do |field|
          [ field, attributes.key?(field) ? attributes[field] : existing.public_send(field) ]
        end
        if !existing.persisted? || attributes.fetch(:status, existing.status) == "active"
          missing = effective_address.select { |_field, value| value.to_s.strip.blank? }.keys
          if missing.any?
            raise ArgumentError,
              "A facility requires an address line, city, state, postal code, and country before it can be saved."
          end
        end
        attributes
      end

      def operating_hour_rows
        rows = @attributes.fetch(:operating_hours).map do |row|
          row = normalize_nested_hash(row, field: :operating_hours, allowed: HOUR_FIELDS)
          normalize_hour(row)
        end
        unless rows.map { |row| row.fetch(:day_of_week) }.uniq.length == rows.length
          raise ArgumentError, "Operating hours must contain one row per day."
        end
        rows
      end

      def replace_operating_hours(site, practice, rows)
        Clinic::SiteOperatingHour.where(practice_id: practice.id, site_id: site.id).delete_all
        rows.each { |row| site.operating_hours.create!(row.merge(practice_id: practice.id)) }
      end

      def hour_exception_rows
        rows = @attributes.fetch(:hour_exceptions).map do |row|
          row = normalize_nested_hash(row, field: :hour_exceptions, allowed: EXCEPTION_FIELDS)
          normalize_exception(row)
        end
        unless rows.map { |row| row.fetch(:date) }.uniq.length == rows.length
          raise ArgumentError, "A facility can have only one exception per date."
        end
        rows
      end

      def replace_hour_exceptions(site, practice, rows)
        Clinic::SiteHourException.where(practice_id: practice.id, site_id: site.id).delete_all
        rows.each { |row| site.hour_exceptions.create!(row.merge(practice_id: practice.id)) }
      end

      def normalize_hour(row)
        day = Integer(row[:day_of_week].to_s, 10) rescue nil
        raise ArgumentError, "Each operating-hours day must be between 0 and 6." unless day&.between?(0, 6)

        closed = boolean!(row[:closed], field: :closed)
        { day_of_week: day, closed: closed }.merge(normalized_times(row[:open_time], row[:close_time], closed))
      end

      def normalize_exception(row)
        date = date!(row[:date], field: :date)
        closed = boolean!(row[:closed], field: :closed)
        {
          date: date,
          closed: closed,
          reason: optional_string(row[:reason], field: :reason, maximum: 200)
        }.merge(normalized_times(row[:open_time], row[:close_time], closed))
      end

      def normalized_times(open_time, close_time, closed)
        return { open_time: nil, close_time: nil } if closed

        opening = required_string!(open_time, field: :open_time, maximum: 5)
        closing = required_string!(close_time, field: :close_time, maximum: 5)
        valid = opening.match?(/\A(?:[01]\d|2[0-3]):[0-5]\d\z/) &&
          closing.match?(/\A(?:[01]\d|2[0-3]):[0-5]\d\z/) && opening < closing
        unless valid
          raise ArgumentError,
            "Opening and closing times must be valid 24-hour times, with closing later than opening."
        end
        { open_time: opening, close_time: closing }
      end

      def normalize_hash(value, field:)
        value = value.to_unsafe_h if value.respond_to?(:to_unsafe_h)
        raise ArgumentError, "#{field} must be an object." unless value.is_a?(Hash)

        value.each_with_object({}) { |(key, item), result| result[key.to_sym] = item }
      end

      def normalize_nested_hash(value, field:, allowed:)
        row = normalize_hash(value, field: field)
        unknown = row.keys - allowed
        raise ArgumentError, "#{unknown.first} is not a supported #{field} field." if unknown.any?

        row
      end

      def validate_array!(field)
        raise ArgumentError, "#{field} must be an array." unless @attributes[field].is_a?(Array)
      end

      def required_string!(value, field:, maximum:)
        text = value.to_s.strip
        if text.empty? || text.length > maximum
          raise ArgumentError, "#{field} is required and must be at most #{maximum} characters."
        end
        text
      end

      def optional_string(value, field:, maximum:)
        return nil if value.nil?

        text = value.to_s.strip
        raise ArgumentError, "#{field} must be at most #{maximum} characters." if text.length > maximum
        text.presence
      end

      def enum!(value, field:, allowed:)
        text = required_string!(value, field: field, maximum: 80)
        raise ArgumentError, "#{field} must be one of: #{allowed.join(', ')}." unless allowed.include?(text)
        text
      end

      def boolean!(value, field:)
        case value
        when true, "true" then true
        when false, "false" then false
        else raise ArgumentError, "#{field} must be true or false."
        end
      end

      def date!(value, field:)
        Date.iso8601(required_string!(value, field: field, maximum: 10))
      rescue Date::Error
        raise ArgumentError, "#{field} must be an ISO 8601 date."
      end

      def timestamp!(value, field:)
        return value if value.is_a?(Time) || value.is_a?(ActiveSupport::TimeWithZone)

        text = required_string!(value, field: field, maximum: 80)
        raise ArgumentError unless text.match?(/(?:Z|[+-]\d{2}:\d{2})\z/)
        Time.iso8601(text)
      rescue ArgumentError
        raise ArgumentError, "#{field} must be an ISO 8601 timestamp with an offset."
      end
    end
  end
end
