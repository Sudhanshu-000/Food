export function postAuthRoute(
  nextStep: string | null | undefined,
  identifier?: string,
): string {
  if (nextStep === 'VERIFY_MOBILE' || nextStep === 'VERIFY_EMAIL') {
    const step = nextStep;
    const query = identifier
      ? `?step=${step}&identifier=${encodeURIComponent(identifier)}`
      : `?step=${step}`;
    return `/verify${query}`;
  }
  if (nextStep === 'ACCEPT_TERMS') return '/terms';
  if (nextStep === 'COMPLETE_CUSTOMER_PROFILE') return '/customer-profile';
  if (nextStep === 'COMPLETE_SELLER_PROFILE' || nextStep === 'COMPLETE_DELIVERY_PROFILE') {
    return '/complete-kyc';
  }
  return '/home';
}

export function stepLabel(step: string | null | undefined): string {
  switch (step) {
    case 'VERIFY_MOBILE':
      return 'Verify mobile number';
    case 'VERIFY_EMAIL':
      return 'Verify email address';
    case 'ACCEPT_TERMS':
      return 'Accept Terms & Conditions';
    case 'COMPLETE_CUSTOMER_PROFILE':
      return 'Complete customer profile';
    case 'COMPLETE_SELLER_PROFILE':
      return 'Complete kitchen KYC';
    case 'COMPLETE_DELIVERY_PROFILE':
      return 'Complete rider KYC';
    case 'WAIT_FOR_ADMIN_APPROVAL':
      return 'Waiting for admin approval';
    default:
      return 'Ready';
  }
}
