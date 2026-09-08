module Clinic
  module Platform
    class PreviewConfiguration
      Result = Data.define(:current, :profile_key, :module_overrides, :modules, :settings, :impact)

      def self.call(practice:, actor:, profile_key:, module_overrides:, expected_configuration_version_id:,
        authority: SetupAuthority)
        practice.with_lock do
          authority.authorize_locked!(practice: practice, actor: actor)
          current = practice.active_configuration_version
          require_draft!(current)
          require_expected!(practice, current, expected_configuration_version_id)
          build(current: current, profile_key: profile_key, module_overrides: module_overrides)
        end
      end

      def self.build(current:, profile_key:, module_overrides:)
        proposal = CapabilityRegistry.compose!(profile_key: profile_key, module_overrides: module_overrides)
        Result.new(
          current: current,
          profile_key: proposal.fetch(:profile_key),
          module_overrides: proposal.fetch(:module_overrides),
          modules: proposal.fetch(:modules),
          settings: proposal.fetch(:settings),
          impact: CapabilityRegistry.transition_impact(
            current: current,
            target_modules: proposal.fetch(:modules),
            target_settings: proposal.fetch(:settings)
          )
        )
      end

      def self.require_draft!(configuration)
        raise ChangeConfiguration::Finalized,
          "Clinic setup is finalized and can no longer be changed." unless configuration&.draft?
      end

      def self.require_expected!(practice, current, expected_id)
        return if current&.id == Integer(expected_id)

        raise ActiveRecord::StaleObjectError.new(practice, "change clinic setup")
      rescue ArgumentError, TypeError
        raise ActiveRecord::StaleObjectError.new(practice, "change clinic setup")
      end

    end
  end
end
