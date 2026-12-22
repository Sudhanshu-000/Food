import type { TermsAudience } from '@ghar-ka-khana/shared-types';

export interface DefaultLegalDocument {
  audience: TermsAudience;
  title: string;
  summary: string;
  content: string;
}

const COMMON = `Ghar Ka Khana ek hyperlocal home-cooked food marketplace hai jo customers ko unke 2 KM radius ke verified home kitchens se fresh khana deliver karta hai.

1. Platform ki bhoomika
Ghar Ka Khana sirf customers, home chefs (sellers) aur delivery partners ko jodne wala platform hai. Khana home chefs khud apne ghar par banate hain aur uski quality, hygiene aur ingredients ke liye home chef zimmedar hai.

2. 2 KM radius service
Delivery sirf hard-capped 2 KM radius ke andar hoti hai. Aapke area ke bahar ke kitchens ya customers ko service nahi di jayegi.

3. Account aur verification
Sahi email, mobile number aur details dena zaroori hai. Mobile aur email OTP verification ke bina account poora active nahi hoga. Ek se zyada fake accounts, galat information ya kisi aur ki identity use karna strictly prohibited hai.

4. Payments
Online payment Razorpay (UPI, cards, netbanking), wallet aur Cash on Delivery (COD) supported hain. COD admin setting se kuch pincodes par band ho sakta hai. Refund policy: cancelled ya failed eligible orders ka refund original payment method ya wallet me platform rules ke hisaab se hota hai.

5. Privacy
Aapki personal information sirf order fulfilment, support aur legal compliance ke liye use hoti hai. Seller ka exact address customer ko kabhi nahi dikhaya jata. Delivery partner ko sirf assigned order ke pickup aur drop address milte hain.

6. Prohibited conduct
Fraud, abusive behaviour, harassment, fake reviews, spam, platform ko bypass karke direct deal karna, ya kisi bhi tarah ka illegal kaam strictly prohibited hai. Aise accounts suspend ya delete kiye ja sakte hain.

7. Changes to terms
Admin samay-samay par in Terms & Conditions ko update kar sakta hai. Naya version publish hone par aapko use accept karna hoga, tabhi aap platform use kar payenge.

8. Support
Kisi bhi problem, order issue ya safety concern ke liye app me support ticket banayein ya platform support number par contact karein.`;

export const DEFAULT_LEGAL_DOCUMENTS: DefaultLegalDocument[] = [
  {
    audience: 'CUSTOMER',
    title: 'Customer Terms & Conditions',
    summary: 'Customer (client) ke liye order, payment, delivery, refund aur privacy rules.',
    content: `# Customer Terms & Conditions

${COMMON}

9. Customer ke liye extra rules
- Order place karte waqt sahi delivery address, landmark aur contact number dena aapki zimmedari hai. Galat address ki wajah se delivery fail hone par refund platform policy ke hisaab se hoga.
- Order confirm hone ke baad kitchen ko use accept ya reject karne ka time milta hai. Reject hone par paid amount refund ya wallet me wapas kiya jayega.
- Cancellation policy kitchen ke accept karne se pehle aur baad me alag ho sakti hai. Ready ya out-for-delivery order cancel karne par charges lag sakte hain.
- Food allergy ya special dietary requirement ho to order note me clearly likhein. Home-cooked food me traces of allergens ho sakte hain.
- Delivery OTP ya contactless delivery instructions delivery partner ko share karein. Order receive karne ke baad timing, packaging ya quality ki problem 24 ghante ke andar report karein.
- Rating aur review sirf sachhi experience ke basis par dein. Fake ya abusive reviews remove kiye ja sakte hain.
- Wallet balance, cashback aur coupons platform rules ke hisaab se use hote hain. Coupons ka misuse karne par account suspend ho sakta hai.

Terms accept karke aap confirm karte hain ki aapne ye rules padh liye hain aur aap inka palan karenge.`,
  },
  {
    audience: 'SELLER',
    title: 'Home Chef (Seller) Terms & Conditions',
    summary: 'Home chefs ke liye KYC, hygiene, menu, orders, commission aur payout rules.',
    content: `# Home Chef (Seller) Terms & Conditions

${COMMON}

9. Home chef ke liye extra rules
- Aapko admin dwara kitchen KYC approve hone ke baad hi live jaana hoga. Live-camera se li gayi asli kitchen, profile, govt ID aur FSSAI (agar applicable ho) photos upload karna zaroori hai. Gallery se li gayi purani photos allowed nahi hain.
- Kitchen ki hygiene, safai, fresh ingredients, packaging aur food safety ke liye aap 100% zimmedar hain. FSSAI aur local food safety laws ka palan karna aapki zimmedari hai.
- Menu me dish ka sahi naam, price, food type (Veg/Non-Veg/Egg/Vegan), ingredients aur preparation time likhna zaroori hai. Photos live-camera se li gayi honi chahiye.
- Har dish admin approval ke baad hi customers ko dikhegi. Admin kisi bhi dish ya kitchen profile ko reject, suspend ya archive kar sakta hai.
- Order aane par seller response timeout ke andar accept ya reject karein. Baar-baar order reject karne ya kitchen band rakhne par rating aur visibility par asar padega.
- Available portions, daily order limit aur kitchen ONLINE/OFFLINE status honestly update karein. Order accept hone ke baad stock reduce hota hai aur reject/cancel par wapas add hota hai.
- Platform commission order value par platform setting ke hisaab se katega. Seller earnings wallet me credit hote hain aur payout request admin approval ke baad process hoti hai.
- Customer ka exact address, phone number ya personal details platform ke bahar share karna ya direct deal karna strictly prohibited hai. Customer se sirf platform ke through baat karein.
- Galat KYC, fake food photos, expired ingredients, hygiene violation ya customer complaints par kitchen suspend ya permanently ban ki ja sakti hai aur pending payout roka ja sakta hai.

Terms accept karke aap confirm karte hain ki aap in sabhi seller rules ka palan karenge.`,
  },
  {
    audience: 'DELIVERY_PARTNER',
    title: 'Delivery Partner Terms & Conditions',
    summary: 'Delivery partners ke liye KYC, safety, pickup/drop, privacy aur earnings rules.',
    content: `# Delivery Partner Terms & Conditions

${COMMON}

9. Delivery partner ke liye extra rules
- Delivery ka kaam shuru karne se pehle admin dwara aapki KYC approve hona zaroori hai. Live-camera se profile photo, driving license, govt ID aur payout details submit karein.
- Aapko valid driving license, vehicle documents aur bike/car insurance (agar applicable ho) current rakhne honge. Bina valid license ya vehicle ke delivery karna allowed nahi hai.
- Pickup ke waqt sealed packaged order seller se verify karein. Order me kuch missing ya damaged lage to turant support ko report karein; customer ko galat order deliver na karein.
- Customer ka exact address, phone number aur order details sirf assigned delivery ke liye use karein. Kisi third party ko share karna, screenshot lena ya platform ke bahar direct deal karna strictly prohibited hai.
- Delivery ke waqt customer se delivery OTP verify karein aur order deliver hone par status app me update karein. Delivery proof ke liye live photo / OTP verification lag sakta hai.
- Rider app me ONLINE/OFFLINE status aur location accurately rakhein. Fake location, multiple accounts ya order accept karke deliver na karna fraud maana jayega.
- Customer, seller aur support ke saath respectful behaviour rakhein. Kisi bhi tarah ki harassment, abuse ya misbehaviour par account turant suspend hoga.
- Rider earnings delivered orders ke hisaab se wallet me credit hote hain. Payout request admin approval aur verification ke baad process hoti hai.
- Accident, vehicle breakdown ya emergency me turant support ko inform karein. Apni aur doosron ki safety sabse pehle hai.

Terms accept karke aap confirm karte hain ki aap in sabhi delivery partner rules ka palan karenge.`,
  },
  {
    audience: 'ADMIN',
    title: 'Admin & Support Terms of Use',
    summary: 'Admin, super-admin aur support team ke liye access, privacy aur data rules.',
    content: `# Admin & Support Terms of Use

${COMMON}

9. Admin aur support team ke liye extra rules
- Admin dashboard ka access sirf authorized ADMIN aur SUPER_ADMIN users ko hai. Apna login password aur session kisi ke saath share na karein.
- Admin users customer, seller, delivery partner aur order data dekhte hain. Ye data sirf platform operations, KYC verification, order support aur legal compliance ke liye use kiya jayega.
- Seller exact address, customer exact address aur phone numbers sirf zarurat ke hisaab se dekhein aur kisi external person ko share na karein.
- KYC approve, reject ya suspend karne se pehle submitted documents aur details dhyan se verify karein. Galat approval ya biased decision platform policy ka violation hai.
- Terms & Conditions publish karte waqt sahi audience select karein. Naya version publish hone par us audience ke sabhi users ko dobara accept karna hoga.
- Coupons, payouts, refunds aur platform settings me changes business rules aur senior approval ke hisaab se karein.
- Suspicious activity, data leak ya security incident turant report karein. Kisi bhi user ka private data download karke personal use karna strictly prohibited hai.

Terms accept karke aap confirm karte hain ki aap admin access aur user data ko puri zimmedari se use karenge.`,
  },
];
