Rails.application.config.session_store :cookie_store,
  key: "_meta_clinic_session", same_site: :lax, secure: Rails.env.production?,
  httponly: true, expire_after: 12.hours
