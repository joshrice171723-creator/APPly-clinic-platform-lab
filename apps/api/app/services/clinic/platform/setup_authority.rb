module Clinic
  module Platform
    class SetupAuthority
      def self.can_manage?(practice:, actor:)
        return false unless actor&.active? && Development::TestAccounts.omni?(actor)

        Clinic::Membership.active.exists?(practice_id: practice.id, user_id: actor.id)
      end

      def self.authorize_locked!(practice:, actor:)
        locked_actor = User.lock.find(actor.id)
        membership = Clinic::Membership.active.lock.find_by(
          practice_id: practice.id,
          user_id: locked_actor.id
        )
        return locked_actor if membership && locked_actor.active? && Development::TestAccounts.omni?(locked_actor)

        raise Clinic::Authorization::Denied,
          "Only the authorized Omni implementation operator can manage clinic setup."
      end
    end
  end
end
