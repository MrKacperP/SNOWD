# SNOWD Google Play listing (v2.0.0)

Package: `ca.snowd.app`. Graphics: `store/play/` (make them with `python3 store/compose_play.py`).

- App name (30): SNOWD
- Short description (80): Book a local snow shoveler, or earn money clearing snow nearby.
- Category: Lifestyle. Tags: home services, on-demand.
- Contact email: service.mississauga@gmail.com. Website: https://www.snowd.ca
- Privacy policy: https://www.snowd.ca/policies/privacy
- Account deletion URL: https://www.snowd.ca/account/delete (in the app: App & privacy → Delete account & data)
- Graphics: `icon-512.png` (512x512), `feature-graphic.png` (1024x500), phone screenshots `phone-0*.png` (1080x2160).

## Full description (4000)

Same text as the App Store description in `listing.md`.

## App content answers

- Ads: no ads.
- App access: sign-in required. Give reviewers the demo login snowd@test.com (customer setup finished; the password is typed by the owner).
- Target audience: 18 and over. Not designed for children.
- Content rating (IARC questionnaire): category "All other app types"; no violence, sexual content, profanity, drugs, gambling. Users can interact (chat between customer and shoveler) and share location with each other (shoveler ETA). Digital purchases: no (payments are for a real-world service).
- Financial features: none (Stripe processes card payments for a real-world service; not a financial product).
- Health: none. News: no. Government: no.
- Foreground location only; no background location.

## Data safety answers

Data is encrypted in transit: yes. Users can request deletion: yes (URL above). No data is sold or used for ads.

| Data type | Collected | Shared | Purpose | Optional |
| --- | --- | --- | --- | --- |
| Location: approximate and precise | yes | yes (the customer sees the shoveler's approximate position) | App functionality | yes |
| Personal info: name, email, phone, address, other (ID document for verification) | yes | yes (the other side of a job sees name and service address) | App functionality, Account management, Fraud prevention | phone optional |
| Financial info: purchase history (card details are handled by Stripe) | yes | yes (Stripe) | App functionality | no |
| Messages: in-app messages | yes | yes (the other participant) | App functionality | yes |
| Photos | yes | yes (work photos to the other participant) | App functionality, Fraud prevention | yes |
| Audio: voice messages | yes | yes (the other participant) | App functionality | yes |
| Contacts | no (they stay on the phone; only used to text an invite) | no | | |
| App activity: in-app interactions | yes | no | Analytics, App functionality | no |
| Device or other IDs (push token) | yes | no | App functionality | no |
