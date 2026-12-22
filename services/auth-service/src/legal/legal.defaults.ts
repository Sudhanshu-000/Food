import type { TermsAudience } from '@ghar-ka-khana/shared-types';

export interface DefaultLegalDocument {
  audience: TermsAudience;
  title: string;
  summary: string;
  content: string;
}

const COMMON = `Ghar Ka Khana is a hyperlocal home-cooked food marketplace that delivers fresh meals from verified home kitchens to customers within a hard-capped 2 KM radius.

1. Role of the platform
Ghar Ka Khana is only a marketplace that connects customers, home chefs (sellers), and delivery partners. Food is prepared by home chefs in their own homes, and the home chef is responsible for its quality, hygiene, and ingredients.

2. 2 KM radius service
Delivery is available only within the hard-capped 2 KM radius. Kitchens and customers outside your area will not be served.

3. Account and verification
You must provide a correct email address, mobile number, and accurate details. An account is not fully active until both mobile and email OTP verification are complete. Creating multiple fake accounts, submitting false information, or using someone else's identity is strictly prohibited.

4. Payments
Online payments are supported through Razorpay (UPI, cards, netbanking), along with wallet payments and Cash on Delivery (COD). COD may be disabled for certain pincodes by admin settings. Refund policy: eligible cancelled or failed orders are refunded to the original payment method or wallet according to platform rules.

5. Privacy
Your personal information is used only for order fulfilment, support, and legal compliance. A seller's exact address is never shown to customers. Delivery partners receive only the pickup and drop addresses for their assigned orders.

6. Prohibited conduct
Fraud, abusive behaviour, harassment, fake reviews, spam, bypassing the platform to make direct deals, or any illegal activity is strictly prohibited. Such accounts may be suspended or deleted.

7. Changes to terms
The admin may update these Terms & Conditions from time to time. When a new version is published, you must accept it before you can continue using the platform.

8. Support
For any problem, order issue, or safety concern, create a support ticket in the app or contact the platform support number.`;

export const DEFAULT_LEGAL_DOCUMENTS: DefaultLegalDocument[] = [
  {
    audience: 'CUSTOMER',
    title: 'Customer Terms & Conditions',
    summary: 'Order, payment, delivery, refund, and privacy rules for customers (clients).',
    content: `# Customer Terms & Conditions

${COMMON}

9. Additional rules for customers
- When placing an order, you are responsible for providing the correct delivery address, landmark, and contact number. If a delivery fails because of an incorrect address, any refund will follow the platform policy.
- After an order is confirmed, the kitchen gets time to accept or reject it. If the order is rejected, the paid amount will be refunded to the original payment method or wallet.
- The cancellation policy may differ before and after the kitchen accepts the order. Charges may apply if a ready or out-for-delivery order is cancelled.
- If you have a food allergy or a special dietary requirement, state it clearly in the order note. Home-cooked food may contain traces of allergens.
- Share the delivery OTP or contactless delivery instructions with the delivery partner. If there is an issue with timing, packaging, or quality after receiving the order, report it within 24 hours.
- Give ratings and reviews based only on your genuine experience. Fake or abusive reviews may be removed.
- Wallet balance, cashback, and coupons are used according to platform rules. Misusing coupons may lead to account suspension.

By accepting these terms, you confirm that you have read these rules and will follow them.`,
  },
  {
    audience: 'SELLER',
    title: 'Home Chef (Seller) Terms & Conditions',
    summary: 'KYC, hygiene, menu, orders, commission, and payout rules for home chefs.',
    content: `# Home Chef (Seller) Terms & Conditions

${COMMON}

9. Additional rules for home chefs
- You may go live only after the admin approves your kitchen KYC. You must upload genuine kitchen, profile, government ID, and FSSAI (if applicable) photos captured with the live camera. Old photos selected from the gallery are not allowed.
- You are 100% responsible for kitchen hygiene, cleanliness, fresh ingredients, packaging, and food safety. Complying with FSSAI and local food safety laws is your responsibility.
- Every menu dish must include an accurate name, price, food type (Veg/Non-Veg/Egg/Vegan), ingredients, and preparation time. Photos must be captured with the live camera.
- Each dish is shown to customers only after admin approval. The admin may reject, suspend, or archive any dish or kitchen profile.
- When an order arrives, accept or reject it within the seller response timeout. Repeatedly rejecting orders or keeping the kitchen closed will affect your rating and visibility.
- Update available portions, daily order limits, and kitchen ONLINE/OFFLINE status honestly. Stock is reduced when an order is accepted and added back when it is rejected or cancelled.
- Platform commission is deducted from the order value according to platform settings. Seller earnings are credited to the wallet, and payout requests are processed after admin approval.
- Sharing a customer's exact address, phone number, or personal details outside the platform, or making direct deals, is strictly prohibited. Communicate with customers only through the platform.
- False KYC details, fake food photos, expired ingredients, hygiene violations, or customer complaints may result in the kitchen being suspended or permanently banned and pending payouts being held.

By accepting these terms, you confirm that you will follow all of these seller rules.`,
  },
  {
    audience: 'DELIVERY_PARTNER',
    title: 'Delivery Partner Terms & Conditions',
    summary: 'KYC, safety, pickup/drop, privacy, and earnings rules for delivery partners.',
    content: `# Delivery Partner Terms & Conditions

${COMMON}

9. Additional rules for delivery partners
- Your KYC must be approved by the admin before you start making deliveries. Submit your profile photo, driving license, government ID, and payout details using the live camera.
- You must keep a valid driving license, vehicle documents, and bike/car insurance (if applicable) up to date. Delivering without a valid license or vehicle is not allowed.
- Verify the sealed, packaged order with the seller at pickup. If anything is missing or damaged, report it to support immediately; do not deliver an incorrect order to the customer.
- Use the customer's exact address, phone number, and order details only for the assigned delivery. Sharing them with any third party, taking screenshots, or making direct deals outside the platform is strictly prohibited.
- Verify the delivery OTP with the customer at delivery and update the order status in the app once delivered. Live photo or OTP verification may be required as delivery proof.
- Keep your ONLINE/OFFLINE status and location accurate in the rider app. Fake locations, multiple accounts, or accepting orders without delivering them will be treated as fraud.
- Be respectful towards customers, sellers, and support. Any form of harassment, abuse, or misbehaviour will result in immediate account suspension.
- Rider earnings are credited to the wallet based on delivered orders. Payout requests are processed after admin approval and verification.
- Inform support immediately in case of an accident, vehicle breakdown, or emergency. Your safety and the safety of others comes first.

By accepting these terms, you confirm that you will follow all of these delivery partner rules.`,
  },
  {
    audience: 'ADMIN',
    title: 'Admin & Support Terms of Use',
    summary: 'Access, privacy, and data rules for admins, super admins, and the support team.',
    content: `# Admin & Support Terms of Use

${COMMON}

9. Additional rules for admins and the support team
- Access to the admin dashboard is limited to authorized ADMIN and SUPER_ADMIN users. Never share your login password or session with anyone.
- Admin users can view customer, seller, delivery partner, and order data. This data must be used only for platform operations, KYC verification, order support, and legal compliance.
- View seller exact addresses, customer exact addresses, and phone numbers only when necessary, and never share them with external persons.
- Carefully verify submitted documents and details before approving, rejecting, or suspending KYC. Incorrect approvals or biased decisions violate platform policy.
- Select the correct audience when publishing Terms & Conditions. When a new version is published, all users in that audience must accept it again.
- Make changes to coupons, payouts, refunds, and platform settings according to business rules and senior approval.
- Report suspicious activity, data leaks, or security incidents immediately. Downloading any user's private data for personal use is strictly prohibited.

By accepting these terms, you confirm that you will use admin access and user data with full responsibility.`,
  },
];
