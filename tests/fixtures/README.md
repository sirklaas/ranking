# Local show test

`local-pocketbase.cjs` is a limited, disposable in-memory PocketBase stand-in. It binds to 127.0.0.1:18190 and starts with one synthetic session. It is not a full PocketBase implementation; its state disappears when stopped.

To test locally, run these commands in separate terminals from the project root:

```sh
node tests/fixtures/local-pocketbase.cjs
NEXT_PUBLIC_PB_URL=http://127.0.0.1:18190 NEXT_PUBLIC_POCKETBASE_URL=http://127.0.0.1:18190 PB_ADMIN_EMAIL=test@example.test PB_ADMIN_PASSWORD=local-test PB_ADMIN_TOKEN='' PB_MOTHERFILE_COLLECTION=motherfile PB_MOTHERFILE_RECORD_ID=localtestmother npm run dev -- -H 127.0.0.1 -p 3148
```

Use only `http://127.0.0.1:3148` for this test. Check that both commands are running before opening the app. Stop both after testing. Do not use the test backend for a real show.

The fixture supports the session and motherfile operations needed for the basic intro, Top 3 and finale flow. It does not simulate real PocketBase persistence, realtime subscriptions, production permissions, all voting rounds, or multiple simultaneous shows.
