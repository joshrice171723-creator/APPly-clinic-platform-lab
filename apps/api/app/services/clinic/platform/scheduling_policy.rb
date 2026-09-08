module Clinic
  module Platform
    class SchedulingPolicy
      def self.for(configuration)
        new(configuration)
      end

      attr_reader :configuration, :key, :version

      def initialize(configuration)
        @configuration = configuration || raise(ArgumentError, "Clinic configuration is required.")
        @settings = configuration.scheduling_settings
        @key = @settings.fetch("policy_key")
        @version = Integer(@settings.fetch("policy_version"))
      end

      def validate!(starts_at:, ends_at:, room:)
        duration = (ends_at - starts_at) / 60.0 if starts_at && ends_at
        minimum = Integer(@settings.fetch("minimum_duration_minutes"))
        maximum = Integer(@settings.fetch("maximum_duration_minutes"))
        unless duration && duration >= minimum && duration <= maximum
          raise ArgumentError, "Appointment duration must be between #{minimum} and #{maximum} minutes for this clinic profile."
        end
        if @settings.fetch("room_mode") == "required" && room.nil?
          raise ArgumentError, "A room is required for this clinic profile."
        end
        true
      end
    end
  end
end
