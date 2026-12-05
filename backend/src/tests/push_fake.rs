use super::*;
use axum::routing::post;
use ring::{aead, agreement};
use tokio::task::JoinHandle;

pub(super) type RecordedRequests = Arc<Mutex<Vec<(String, Vec<u8>)>>>;

pub(super) struct FakePushServer {
    pub(super) url: String,
    requests: RecordedRequests,
    task: JoinHandle<()>,
}

impl Drop for FakePushServer {
    fn drop(&mut self) {
        self.task.abort();
    }
}

impl FakePushServer {
    pub(super) async fn bodies(&self, path: &str) -> Vec<Value> {
        self.requests
            .lock()
            .await
            .iter()
            .filter(|(request_path, _)| request_path == path)
            .map(|(_, body)| serde_json::from_slice(body).unwrap_or(Value::Null))
            .collect()
    }

    pub(super) async fn raw(&self, path: &str) -> Vec<Vec<u8>> {
        self.requests
            .lock()
            .await
            .iter()
            .filter(|(request_path, _)| request_path == path)
            .map(|(_, body)| body.clone())
            .collect()
    }
}

pub(super) async fn fake_push_server(
    send_status: StatusCode,
    send_ticket: Value,
    receipts: Value,
) -> FakePushServer {
    let requests: RecordedRequests = Arc::new(Mutex::new(Vec::new()));
    let send_requests = requests.clone();
    let receipt_requests = requests.clone();
    let web_requests = requests.clone();
    let app = Router::new()
        .route(
            "/send",
            post(move |body: axum::body::Bytes| {
                let requests = send_requests.clone();
                let ticket = send_ticket.clone();
                async move {
                    let messages: Vec<Value> = serde_json::from_slice(&body).unwrap();
                    requests.lock().await.push(("/send".into(), body.to_vec()));
                    let tickets: Vec<Value> = messages.iter().map(|_| ticket.clone()).collect();
                    (send_status, Json(serde_json::json!({ "data": tickets })))
                }
            }),
        )
        .route(
            "/getReceipts",
            post(move |body: axum::body::Bytes| {
                let requests = receipt_requests.clone();
                let receipts = receipts.clone();
                async move {
                    requests
                        .lock()
                        .await
                        .push(("/getReceipts".into(), body.to_vec()));
                    Json(serde_json::json!({ "data": receipts }))
                }
            }),
        )
        .route(
            "/web/{status}",
            post(move |Path(status): Path<u16>, body: axum::body::Bytes| {
                let requests = web_requests.clone();
                async move {
                    requests.lock().await.push(("/web".into(), body.to_vec()));
                    StatusCode::from_u16(status).unwrap()
                }
            }),
        );
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let address = listener.local_addr().unwrap();
    let task = tokio::spawn(async move {
        axum::serve(listener, app).await.unwrap();
    });
    FakePushServer {
        url: format!("http://{address}"),
        requests,
        task,
    }
}

pub(super) fn ok_ticket() -> Value {
    serde_json::json!({ "status": "ok", "id": "ticket-1" })
}

pub(super) struct TestUserAgent {
    private_key: agreement::EphemeralPrivateKey,
    pub(super) public_key: Vec<u8>,
    pub(super) auth: [u8; 16],
}

impl TestUserAgent {
    pub(super) fn new() -> Self {
        let rng = ring::rand::SystemRandom::new();
        let private_key =
            agreement::EphemeralPrivateKey::generate(&agreement::ECDH_P256, &rng).unwrap();
        let public_key = private_key.compute_public_key().unwrap().as_ref().to_vec();
        Self {
            private_key,
            public_key,
            auth: [9u8; 16],
        }
    }

    pub(super) fn decrypt(self, body: &[u8]) -> Vec<u8> {
        let salt = &body[..16];
        let record_size = u32::from_be_bytes(body[16..20].try_into().unwrap());
        assert_eq!(record_size, 4096);
        let key_id_len = body[20] as usize;
        let server_public = &body[21..21 + key_id_len];
        let mut record = body[21 + key_id_len..].to_vec();
        let keys = agreement::agree_ephemeral(
            self.private_key,
            &agreement::UnparsedPublicKey::new(&agreement::ECDH_P256, server_public),
            |secret| derive_content_keys(secret, &self.auth, &self.public_key, server_public, salt),
        )
        .unwrap();
        let key =
            aead::LessSafeKey::new(aead::UnboundKey::new(&aead::AES_128_GCM, &keys.key).unwrap());
        let plain = key
            .open_in_place(
                aead::Nonce::assume_unique_for_key(keys.nonce),
                aead::Aad::empty(),
                &mut record,
            )
            .unwrap();
        assert_eq!(plain.last(), Some(&2), "last record delimiter");
        plain[..plain.len() - 1].to_vec()
    }
}
