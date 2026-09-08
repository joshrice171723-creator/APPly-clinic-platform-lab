module Clinic
  module Implementation
    class Authority
      def self.can_access?(actor:)
        actor&.active? && Development::TestAccounts.omni?(actor)
      end

      def self.can_manage?(practice:, actor:)
        can_access?(actor: actor) && ImplementationTarget.exists?(practice_id: practice.id)
      end

      def self.authorize!(actor:)
        return actor if can_access?(actor: actor)

        raise Clinic::Authorization::Denied,
          "Only the authorized Omni implementation operator can access clinic implementation."
      end

      def self.authorize_locked!(practice: nil, actor:)
        locked_actor = User.lock.find(actor.id)
        target_exists = practice.nil? || ImplementationTarget.exists?(practice_id: practice.id)
        return locked_actor if target_exists && can_access?(actor: locked_actor)

        raise Clinic::Authorization::Denied,
          "Only the authorized Omni implementation operator can manage this clinic implementation."
      end
    end
  end
end
