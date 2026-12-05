use anyhow::{Context, Result, anyhow};
use ring::{aead, agreement, hmac, rand::SecureRandom, rand::SystemRandom};

pub(crate) const WEB_PUSH_PUBLIC_KEY_LEN: usize = 65;
pub(crate) const WEB_PUSH_AUTH_LEN: usize = 16;
const RECORD_SIZE: u32 = 4096;
const SALT_LEN: usize = 16;

pub(crate) struct ContentKeys {
    pub(crate) key: [u8; 16],
    pub(crate) nonce: [u8; 12],
}

fn hmac_sha256(key: &[u8], parts: &[&[u8]]) -> hmac::Tag {
    let key = hmac::Key::new(hmac::HMAC_SHA256, key);
    let mut context = hmac::Context::with_key(&key);
    for part in parts {
        context.update(part);
    }
    context.sign()
}

pub(crate) fn derive_content_keys(
    ecdh_secret: &[u8],
    auth: &[u8],
    ua_public: &[u8],
    as_public: &[u8],
    salt: &[u8],
) -> ContentKeys {
    let prk_key = hmac_sha256(auth, &[ecdh_secret]);
    let ikm = hmac_sha256(
        prk_key.as_ref(),
        &[b"WebPush: info\0", ua_public, as_public, &[1]],
    );
    let prk = hmac_sha256(salt, &[ikm.as_ref()]);
    let cek = hmac_sha256(prk.as_ref(), &[b"Content-Encoding: aes128gcm\0", &[1]]);
    let nonce = hmac_sha256(prk.as_ref(), &[b"Content-Encoding: nonce\0", &[1]]);
    let mut keys = ContentKeys {
        key: [0; 16],
        nonce: [0; 12],
    };
    keys.key.copy_from_slice(&cek.as_ref()[..16]);
    keys.nonce.copy_from_slice(&nonce.as_ref()[..12]);
    keys
}

pub(crate) fn web_push_public_key_is_valid(ua_public: &[u8]) -> bool {
    if ua_public.len() != WEB_PUSH_PUBLIC_KEY_LEN || ua_public[0] != 4 {
        return false;
    }
    let rng = SystemRandom::new();
    let Ok(private) = agreement::EphemeralPrivateKey::generate(&agreement::ECDH_P256, &rng) else {
        return false;
    };
    agreement::agree_ephemeral(
        private,
        &agreement::UnparsedPublicKey::new(&agreement::ECDH_P256, ua_public),
        |_| (),
    )
    .is_ok()
}

/// RFC 8291 message encryption with the RFC 8188 `aes128gcm` content coding,
/// as one record.
pub(crate) fn encrypt_web_push(payload: &[u8], ua_public: &[u8], auth: &[u8]) -> Result<Vec<u8>> {
    if payload.len() + 17 > RECORD_SIZE as usize {
        anyhow::bail!("web push payload is too large");
    }
    let rng = SystemRandom::new();
    let private = agreement::EphemeralPrivateKey::generate(&agreement::ECDH_P256, &rng)
        .map_err(|_| anyhow!("could not create a web push key"))?;
    let as_public = private
        .compute_public_key()
        .map_err(|_| anyhow!("could not derive a web push key"))?;
    let mut salt = [0u8; SALT_LEN];
    rng.fill(&mut salt)
        .map_err(|_| anyhow!("could not create a web push salt"))?;
    let keys = agreement::agree_ephemeral(
        private,
        &agreement::UnparsedPublicKey::new(&agreement::ECDH_P256, ua_public),
        |secret| derive_content_keys(secret, auth, ua_public, as_public.as_ref(), &salt),
    )
    .map_err(|_| anyhow!("invalid web push subscription key"))?;

    let mut record = payload.to_vec();
    record.push(2);
    let sealing_key = aead::LessSafeKey::new(
        aead::UnboundKey::new(&aead::AES_128_GCM, &keys.key)
            .map_err(|_| anyhow!("invalid web push content key"))?,
    );
    sealing_key
        .seal_in_place_append_tag(
            aead::Nonce::assume_unique_for_key(keys.nonce),
            aead::Aad::empty(),
            &mut record,
        )
        .map_err(|_| anyhow!("web push encryption failed"))?;

    let mut body = Vec::with_capacity(SALT_LEN + 5 + as_public.as_ref().len() + record.len());
    body.extend_from_slice(&salt);
    body.extend_from_slice(&RECORD_SIZE.to_be_bytes());
    body.push(u8::try_from(as_public.as_ref().len()).context("web push key id is too long")?);
    body.extend_from_slice(as_public.as_ref());
    body.extend_from_slice(&record);
    Ok(body)
}
