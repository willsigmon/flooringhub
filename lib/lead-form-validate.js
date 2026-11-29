(function () {
  'use strict';

  var EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
  var MAX_DETAILS_CHARS = 500;

  function validateLeadFields(values) {
    var input = values && typeof values === 'object' ? values : {};
    var firstName = String(input.firstName || '').trim();
    var lastName = String(input.lastName || '').trim();
    var email = String(input.email || '').trim();
    var phone = String(input.phone || '').trim();
    var service = String(input.service || '').trim();
    var details = String(input.details || '').trim();
    var errors = {};

    if (!firstName) errors.firstName = 'This field is required.';
    if (!lastName) errors.lastName = 'This field is required.';

    if (!email) {
      errors.email = 'This field is required.';
    } else if (!EMAIL_RE.test(email)) {
      errors.email = 'Please enter a valid email.';
    }

    if (!service) errors.service = 'Please choose a service.';

    if (phone && phone.replace(/\D/g, '').length < 10) {
      errors.phone = 'Please enter a valid phone number.';
    }

    if (details.length > MAX_DETAILS_CHARS) {
      errors.details = 'Please keep details under 500 characters.';
    }

    return {
      ok: Object.keys(errors).length === 0,
      errors: errors
    };
  }

  function formatLeadDeliveryError(message, phoneDisplay) {
    var base = String(message || 'Network issue. Please try again in a moment.').trim();
    var phone = String(phoneDisplay || '').trim();
    if (!phone) return base;
    if (base.indexOf(phone) !== -1) return base;
    return base.replace(/[.]+$/, '') + '. Or call Tom at ' + phone + '.';
  }

  var api = {
    validateLeadFields: validateLeadFields,
    formatLeadDeliveryError: formatLeadDeliveryError,
    MAX_DETAILS_CHARS: MAX_DETAILS_CHARS
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }

  if (typeof window !== 'undefined') {
    window.LeadFormValidate = api;
  }
})();
