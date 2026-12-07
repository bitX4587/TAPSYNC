import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Verify email',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

interface Props {
  searchParams: Promise<{ token?: string; status?: string }>;
}

export default async function VerifyEmailPage({ searchParams }: Props) {
  const { token, status } = await searchParams;

  let title = 'Verify your email';
  let message = 'Confirm your email address to enable email and password account recovery.';
  if (status === 'verified') {
    title = 'Email verified';
    message = 'Your email is verified. You can return to TapSync and use email and password to restore your account.';
  } else if (status === 'invalid') {
    title = 'Link expired or invalid';
    message = 'This verification link is invalid or has expired. Request a new link from Secure Your Account in TapSync.';
  } else if (status === 'unavailable') {
    title = 'Verification unavailable';
    message = 'We could not verify your email right now. Please try again later.';
  }

  const hasToken = typeof token === 'string' && /^[A-Za-z0-9_-]{43}$/.test(token);

  return (
    <main
      style={{
        minHeight: '100vh',
        display: 'grid',
        placeItems: 'center',
        padding: '24px',
        background: '#f5f7fb',
        fontFamily: 'Arial, sans-serif',
      }}
    >
      <section
        style={{
          width: '100%',
          maxWidth: '440px',
          padding: '32px',
          borderRadius: '16px',
          background: '#fff',
          boxShadow: '0 8px 32px rgba(20, 32, 54, 0.1)',
        }}
      >
        <h1 style={{ marginTop: 0 }}>{title}</h1>
        <p style={{ lineHeight: 1.6 }}>{message}</p>
        {hasToken && !status ? (
          <form action="/api/verify-email" method="post">
            <input type="hidden" name="token" value={token} />
            <button
              type="submit"
              style={{
                width: '100%',
                padding: '14px 18px',
                border: 0,
                borderRadius: '8px',
                background: '#1d4ed8',
                color: '#fff',
                fontSize: '16px',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Verify email address
            </button>
          </form>
        ) : null}
      </section>
    </main>
  );
}
