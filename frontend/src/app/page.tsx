import { Suspense } from 'react';
import { Chat } from '@/features/chat/Chat';
import { GoogleOAuthReturnToast } from '@/features/google/GoogleOAuthReturnToast';

export default function Home() {
  return (
    <>
      <Suspense fallback={null}>
        <GoogleOAuthReturnToast />
      </Suspense>
      <Chat />
    </>
  );
}
