# Put Medora online

You need a Google account, the [gcloud CLI](https://cloud.google.com/sdk/docs/install) and a Firebase project on the Blaze plan (Cloud Run requires billing). Replace `PROJECT` with your project ID.

1. In the [Firebase console](https://console.firebase.google.com) create a project and a Firestore database in **production mode**, for example in `europe-west1`. Firestore cannot change region later.
2. **Authentication > Sign-in method:** enable **Email/Password**. **Authentication > Settings > User actions:** turn off **Enable create (sign-up)**. Users sign in with a username; the email address is internal.
3. Publish the security rules and indexes:
   ```
   npx firebase login
   npx firebase deploy --only firestore:rules,firestore:indexes --project PROJECT
   ```
4. Copy `.env.example` to `.env` and fill in the project ID and Web API key (**Project settings > General**). `.env` is ignored by Git.
5. Create the first Admin. The password is typed at a prompt and is not stored:
   ```
   gcloud auth application-default login
   gcloud auth application-default set-quota-project PROJECT
   node --env-file=.env scripts/create-admin.js USERNAME "FULL NAME"
   ```
6. Give the app its own service account with only the rights it needs, then deploy:
   ```
   gcloud config set project PROJECT
   gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com identitytoolkit.googleapis.com
   gcloud iam service-accounts create medora-app
   gcloud projects add-iam-policy-binding PROJECT --member=serviceAccount:medora-app@PROJECT.iam.gserviceaccount.com --role=roles/datastore.user
   gcloud projects add-iam-policy-binding PROJECT --member=serviceAccount:medora-app@PROJECT.iam.gserviceaccount.com --role=roles/firebaseauth.admin
   gcloud run deploy medora --source . --region europe-west1 --allow-unauthenticated --max-instances 1 --service-account medora-app@PROJECT.iam.gserviceaccount.com --set-env-vars GOOGLE_CLOUD_PROJECT=PROJECT,FIREBASE_WEB_API_KEY=WEB_API_KEY,PHARMACY_TIMEZONE=Asia/Amman
   ```
   `--allow-unauthenticated` makes the sign-in page reachable; Medora itself checks every request. No service-account key file is needed, so never create one. Keep `--max-instances 1`: the login limit is counted per instance.
7. Turn on daily backups and check them:
   ```
   gcloud firestore backups schedules create --database="(default)" --recurrence=daily --retention=7d
   ```

After deploying, sign in, add one medicine, record one incoming and one outgoing movement, and check the history.
