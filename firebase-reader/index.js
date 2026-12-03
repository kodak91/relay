const { initializeApp } = require('firebase-admin/app');
const { getFirestore, Timestamp } = require('firebase-admin/firestore');
const { onRequest } = require('firebase-functions/v2/https');
const { defineSecret, defineString } = require('firebase-functions/params');
const { createHandler, queryTranscript } = require('./workspaceReader');

const REGION = 'asia-northeast3';
const db = getFirestore(initializeApp());
const READER_PROJECT = defineString('RELAY_READER_PROJECT_ID', { description: 'Approved Relay workspace document ID' });
const READER_KEY = defineSecret('RELAY_READER_ACCESS_KEY');

exports.workspaceReader = onRequest({
  region: REGION,
  secrets: [READER_KEY],
  invoker: 'public', // Handler authenticates before any read.
  cors: false,
  maxInstances: 2,
  timeoutSeconds: 15,
  memory: '256MiB',
}, createHandler({
  getConfig: () => {
    const project = process.env.GCLOUD_PROJECT || process.env.GCP_PROJECT;
    return {
      projectId: READER_PROJECT.value(),
      key: READER_KEY.value(),
      host: project ? `${REGION}-${project}.cloudfunctions.net` : '',
    };
  },
  read: (config, now) => queryTranscript(db, config.projectId, now, ms => Timestamp.fromMillis(ms)),
}));
