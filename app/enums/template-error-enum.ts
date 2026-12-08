export enum ETemplateError {
  err400 = 'Bad Request: The request could not be understood by the server.',
  err401 = 'Unauthorized: Authentication is required or has failed.',
  err403 = 'Forbidden: Access to this resource is not permitted.',
  err405 = 'Method Not Allowed: The request method is not supported by this resource.',
  err500other = 'Internal Server Error: An unexpected error occurred on the server.'
}

export enum EAuthenticationError {
  email_not_found = "We couldn't find an email address associated with your Microsoft account.",
  domain_not_authorized = "We couldn't verify your organization's email domain. Your domain is not authorized to access this system.",
  account_not_registered = "We couldn't find an active account associated with your email. Please contact SOC Engineer team.",
  account_inactive = 'Your account is currently inactive or pending approval. Please contact SOC Engineer team.',
  invalid_credentials = 'Invalid username or password.',
  authentication_failed = "We couldn't complete the authentication process. Please try signing in again.",
  authorization_forbidden = 'You do not have permission to access this resource. Please contact SOC Engineer team.',
  fallback = 'An unexpected error occurred. Please try signing in again or contact SOC Engineer team.'
}
