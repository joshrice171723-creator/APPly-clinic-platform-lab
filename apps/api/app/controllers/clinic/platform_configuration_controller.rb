module Clinic
  class PlatformConfigurationController < ApiController
    allow_draft_setup_actions :preview, :update, :finalize

    rescue_from Platform::ChangeConfiguration::Finalized do |error|
      render json: { error: error.message, code: "configuration_finalized" }, status: :unprocessable_entity
    end

    def show
      configuration = current_practice.active_configuration_version
      require_setup_authority! if configuration&.draft?
      render json: payload(configuration)
    end

    def preview
      proposal = Platform::PreviewConfiguration.call(
        practice: current_practice,
        actor: current_user,
        profile_key: params.require(:profile_key),
        module_overrides: module_overrides,
        expected_configuration_version_id: requested_id!(
          params.require(:expected_configuration_version_id), :expected_configuration_version_id
        )
      )
      render json: payload(proposal.current).merge(preview: proposal_payload(proposal))
    end

    def update
      configuration = Platform::ChangeConfiguration.call(
        practice: current_practice,
        actor: current_user,
        profile_key: params.require(:profile_key),
        module_overrides: module_overrides,
        expected_configuration_version_id: requested_id!(
          params.require(:expected_configuration_version_id), :expected_configuration_version_id
        ),
        reason: params.require(:reason)
      )
      render json: payload(configuration)
    end

    def finalize
      configuration = Platform::FinalizeConfiguration.call(
        practice: current_practice,
        actor: current_user,
        expected_configuration_version_id: requested_id!(
          params.require(:expected_configuration_version_id), :expected_configuration_version_id
        ),
        reason: params.require(:reason)
      )
      render json: payload(configuration)
    end

    private

    def payload(configuration)
      Platform::ConfigurationPayload.call(
        practice: current_practice,
        configuration: configuration,
        can_manage_setup: configuration&.draft? &&
          Platform::SetupAuthority.can_manage?(practice: current_practice, actor: current_user)
      )
    end

    def proposal_payload(proposal)
      Platform::ConfigurationPayload.proposal(proposal)
    end

    def module_overrides
      value = params[:module_overrides]
      return {} if value.nil?
      unless value.is_a?(ActionController::Parameters) || value.is_a?(Hash)
        raise ArgumentError, "Module overrides must be an object."
      end

      value.respond_to?(:to_unsafe_h) ? value.to_unsafe_h : value.to_h
    end

    def require_setup_authority!
      return if Platform::SetupAuthority.can_manage?(practice: current_practice, actor: current_user)

      raise Clinic::Authorization::Denied,
        "Only the authorized Omni implementation operator can view draft clinic setup."
    end
  end
end
