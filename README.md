# Free AI Chat

একটা AI-র ফ্রি লিমিট শেষ হলে নিজে থেকে পরের AI-তে চলে যায়, এমন চ্যাট সাইট। ফোনের Chrome-এ অ্যাপের মতো ইনস্টল করা যায়।

## কীভাবে কাজ করে

1. প্রশ্ন আসে `/api/chat`-এ।
2. চেষ্টার ক্রমে (Admin পেজে বা `PROVIDER_ORDER`-এ ঠিক করা) প্রথম প্রোভাইডারের প্রথম key দিয়ে চেষ্টা হয়। key আসে Environment Variables থেকে এবং Admin পেজে সংরক্ষিত key থেকে, দুটোই একসাথে কাজ করে।
3. লিমিট (429), ভুল key, সার্ভার এরর, সময়ের মধ্যে উত্তর না আসা, বা খালি উত্তর হলে পরের key, তারপর পরের মডেল, তারপর পরের প্রোভাইডারে যায়।
4. যে key বা মডেল ব্যর্থ হয় সেটা কিছুক্ষণ বিশ্রামে থাকে (লিমিটে প্রায় ৯০ সেকেন্ড বা প্রোভাইডারের দেওয়া সময়, ভুল key হলে ১ ঘণ্টা), তাই প্রতি প্রশ্নে একই ব্যর্থতা বারবার ঘটে না।
5. উত্তর স্ট্রিম হয়ে আসে এবং নিচে দেখায় কোন প্রোভাইডার ও মডেল উত্তর দিল।

উত্তর আসা শুরু হয়ে গেলে মাঝপথে মডেল বদলানো যায় না। সুইচ হয় শুধু প্রথম অক্ষর আসার আগে।

## ফ্রি key কোথায় পাবেন

| প্রোভাইডার | key নেওয়ার জায়গা | `.env`-এর নাম |
|---|---|---|
| Google Gemini | aistudio.google.com/apikey | `GEMINI_API_KEYS` |
| Groq | console.groq.com/keys | `GROQ_API_KEYS` |
| Cerebras | cloud.cerebras.ai | `CEREBRAS_API_KEYS` |
| OpenRouter | openrouter.ai/keys | `OPENROUTER_API_KEYS` |
| NVIDIA NIM | build.nvidia.com/settings/api-keys | `NVIDIA_API_KEYS` |
| Mistral | console.mistral.ai | `MISTRAL_API_KEYS` |

একটা থাকলেও চলবে। যত বেশি, তত বেশি ফ্রি ব্যবহার। একই প্রোভাইডারের একাধিক key কমা দিয়ে লিখুন: `GROQ_API_KEYS=key1,key2`।

ফ্রি লিমিট প্রোভাইডাররা ঠিক করে এবং বদলাতে পারে। ফ্রি টিয়ারে আপনার ডেটা ট্রেনিংয়ে ব্যবহৃত হতে পারে, তাই সংবেদনশীল কিছু পাঠাবেন না।

## Admin পেজ (`/admin`): ফোন থেকেই key যোগ-মোছা

এখানে করা যায়:
- প্রতিটি প্রোভাইডারে key যোগ ও মোছা, Redeploy ছাড়াই
- key চালু কিনা পরীক্ষা করা
- চেষ্টার ক্রম বদলানো (↑ ↓ বোতামে) এবং প্রোভাইডার বাদ দেওয়া বা যোগ করা
- মডেলের নাম বদলানো
- বিশ্রামে থাকা key মুছে আবার চেষ্টা করানো

key সংরক্ষণ হয় Upstash Redis-এ, **AES-256-GCM দিয়ে এনক্রিপ্ট করে**। Admin পেজে key-এর পুরোটা আর দেখা যায় না, শুধু শেষ ৪ অক্ষর।

### Redis যুক্ত করুন (একবারের কাজ)

1. upstash.com-এ GitHub দিয়ে সাইন আপ করুন → **Create Database** (Redis) → ফ্রি প্ল্যান বেছে নিন।
2. ডেটাবেসের পেজে **REST API** অংশ থেকে `UPSTASH_REDIS_REST_URL` ও `UPSTASH_REDIS_REST_TOKEN` কপি করুন।
   (বিকল্প: Vercel প্রজেক্টের Storage ট্যাব → Marketplace থেকে Upstash যোগ করলে `KV_REST_API_URL` ও `KV_REST_API_TOKEN` নিজে থেকে বসে যায়, সেগুলোও চলবে।)
3. Vercel → Settings → Environment Variables-এ যোগ করুন:
   - `UPSTASH_REDIS_REST_URL`
   - `UPSTASH_REDIS_REST_TOKEN`
   - `ENCRYPTION_SECRET`: কমপক্ষে ১৬ অক্ষরের এলোমেলো একটা শব্দ
   - `APP_PASSWORD`: Admin ও চ্যাটের পাসওয়ার্ড
4. **Redeploy** করুন, তারপর `সাইট-ঠিকানা/admin` খুলুন।

**সতর্কতা:**
- `ENCRYPTION_SECRET` একবার দেওয়ার পর বদলাবেন না। বদলালে আগে সংরক্ষিত key পড়া যাবে না (Admin পেজে "পড়া যায়নি" দেখাবে, মুছে আবার যোগ করতে হবে)। এটা কোথাও নিরাপদে লিখে রাখুন।
- `APP_PASSWORD` সেট না থাকলে Admin পেজ বন্ধ থাকে।
- যে ডিভাইসে পাসওয়ার্ড সেভ হয়েছে সেটা হারালে `APP_PASSWORD` বদলে ফেলুন।
- Admin-এ key যোগ-মোছার পর অন্য সার্ভার ইনস্ট্যান্সে পৌঁছাতে ১৫ সেকেন্ড পর্যন্ত লাগতে পারে।

## নিজের ফোন/কম্পিউটারে চালানো

```bash
npm install
cp .env.example .env.local
# .env.local খুলে key ও APP_PASSWORD বসান
npm run dev
```

তারপর `http://localhost:3000` খুলুন।

## Vercel-এ ডেপ্লয়

1. কোড GitHub-এ পুশ করুন (নিচে Termux ধাপ)।
2. vercel.com → Add New → Project → আপনার রিপো বেছে Import করুন।
3. Environment Variables-এ অন্তত `APP_PASSWORD` দিন, নইলে যে কেউ আপনার ফ্রি key শেষ করে ফেলতে পারে। key গুলো এখানে (`GEMINI_API_KEYS` ইত্যাদি) দিতে পারেন, অথবা উপরের Admin পেজ চালু করে সেখান থেকে দিতে পারেন।
4. Deploy চাপুন।
5. ফোনের Chrome-এ সাইট খুলে মেনু → **Add to Home screen**।

Vercel-এর Hobby প্ল্যানে ফাংশনের সময়সীমা আছে। এই প্রজেক্টে `maxDuration = 60` দেওয়া আছে, তবে আপনার প্ল্যানে কম হলে সেটা প্রযোজ্য হবে।

## Termux থেকে GitHub-এ পুশ

```bash
pkg update && pkg install git unzip -y
termux-setup-storage          # স্টোরেজের অনুমতি দিন

cd ~
unzip ~/storage/downloads/free-ai-chat.zip
cd free-ai-chat

git config --global user.name "আপনার নাম"
git config --global user.email "আপনার-ইমেইল"

git init
git add .
git commit -m "first commit"
git branch -M main
git remote add origin https://github.com/xVoidExecutor/REPO-NAME.git
git push -u origin main
```

- `REPO-NAME` বদলে নিজের রিপোর নাম দিন। আগে github.com-এ একটা খালি রিপো বানিয়ে নিন।
- পুশের সময় Username-এ GitHub ইউজারনেম দিন। Password-এর জায়গায় **Personal Access Token** দিন (GitHub → Settings → Developer settings → Personal access tokens, `repo` অনুমতি সহ)। সাধারণ পাসওয়ার্ড কাজ করবে না।
- `.env.local` বা আসল key কখনো কমিট করবেন না। `.gitignore`-এ এগুলো বাদ দেওয়া আছে। তবু `git status` দিয়ে দেখে নিন।
- রিপো **Private** রাখাই নিরাপদ।

## আগের কোড GitHub-এ থাকলে আপডেট পুশ (Termux)

```bash
cd ~/free-ai-chat
unzip -o ~/storage/downloads/free-ai-chat.zip -d ~/tmp-update
cp -r ~/tmp-update/free-ai-chat/. .
rm -rf ~/tmp-update app/api/status
git add .
git status
git commit -m "Admin page with encrypted key storage"
git push
```

`rm -rf app/api/status` পুরোনো সংস্করণের একটা ফাইল মুছে দেয় যেটা আর লাগে না।

## নতুন প্রোভাইডার যোগ করা

`lib/providers.ts`-এর `PROVIDERS` তালিকায় একটা অবজেক্ট বাড়ান (OpenAI-সামঞ্জস্যপূর্ণ `baseUrl` লাগবে), তারপর `PROVIDER_ORDER`-এ তার `id` যোগ করুন।

## মডেলের নাম কাজ না করলে

মডেলের নাম প্রায়ই বদলায়। `/admin` পেজে কোন key বিশ্রামে আছে দেখুন ও **পরীক্ষা** বোতাম চাপুন। ৪০৪ বা ৪০০ এরর মানে নাম পুরোনো হতে পারে। প্রোভাইডারের সাইটে নতুন নাম দেখে `.env`-এ `GEMINI_MODEL=...` ইত্যাদি দিয়ে বদলান। কমা দিয়ে একাধিক নামও দেওয়া যায়।

## ফাইলের গঠন

```
app/page.tsx             চ্যাট পেজ
app/admin/page.tsx       সেটিংস পেজ (key, ক্রম, মডেল)
app/api/chat/route.ts    স্ট্রিমিং চ্যাট API ও ফলব্যাক
app/api/admin/route.ts   Admin API (key যোগ-মোছা, ক্রম, পরীক্ষা)
lib/providers.ts         প্রোভাইডারের তালিকা
lib/chain.ts             চেষ্টার ক্রম ও বিশ্রাম
lib/store.ts             Upstash Redis-এ সেটিংস
lib/crypto.ts            key এনক্রিপ্ট/ডিক্রিপ্ট
lib/auth.ts              APP_PASSWORD যাচাই
```
