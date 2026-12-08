import { HeartPulse, RotateCw } from 'lucide-react';
import { Component, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { captureError } from '@/lib/analytics';
import { Call000 } from './Call000';

/** If a screen crashes, report it and still show the emergency options. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    captureError(error, { handled: false, source: 'react' });
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="mx-auto flex min-h-svh max-w-md flex-col justify-center gap-4 p-6 text-center">
        <HeartPulse className="mx-auto size-10 text-red-600" />
        <h1 className="text-xl font-semibold">Something went wrong</h1>
        <p className="text-muted-foreground">Your saved data is safe. If you are worried, call your diabetes team or 000.</p>
        <Button className="h-12 text-base" onClick={() => location.reload()}>
          <RotateCw /> Reload
        </Button>
        <Call000 size="lg" className="h-12 text-base" />
      </main>
    );
  }
}
