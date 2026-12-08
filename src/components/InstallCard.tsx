import { Share, Smartphone } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { track } from '@/lib/analytics';

interface InstallPrompt extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const standalone = () =>
  matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent);

/** "Add to home screen": Android/Chrome gets an Install button, iPhone gets the Share → Add to Home Screen steps. */
export function InstallCard() {
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null);
  const [installed, setInstalled] = useState(standalone);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPrompt(e as InstallPrompt);
    };
    const onInstalled = () => setInstalled(true);
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (installed) return null;

  return (
    <Card>
      <CardContent className="flex items-start gap-3">
        <Smartphone className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
        <div className="grid flex-1 gap-2">
          <div>
            <div className="font-medium">Add to home screen</div>
            <div className="text-sm text-muted-foreground">Opens like an app, even without internet.</div>
          </div>
          {prompt ? (
            <Button
              className="w-fit"
              onClick={async () => {
                await prompt.prompt();
                const { outcome } = await prompt.userChoice;
                track('install_prompt', { outcome });
                setPrompt(null);
              }}
            >
              Install
            </Button>
          ) : (
            <div className="flex flex-wrap items-center gap-1 text-sm">
              {isIOS() ? (
                <>
                  In Safari tap <Share className="inline size-4" aria-label="Share" /> then <b>Add to Home Screen</b>.
                </>
              ) : (
                <>
                  Open the browser menu <b>⋮</b> and choose <b>Add to Home screen</b>.
                </>
              )}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
