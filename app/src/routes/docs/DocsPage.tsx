import { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { Card, CardContent, TypographyHeading, TypographyText } from '../../components/ui';

function ConfigurationError() {
  return (
    <main className="contract-auth-page">
      <Card className="contract-auth-card">
        <CardContent>
          <TypographyHeading level={1}>Documentation unavailable</TypographyHeading>
          <TypographyText variant="muted">Supabase authentication is not configured for this deployment.</TypographyText>
        </CardContent>
      </Card>
    </main>
  );
}

export default function DocsPage() {
  const [sessionState, setSessionState] = useState<
    'loading' | 'authenticated' | 'anonymous' | 'unconfigured'
  >(import.meta.env.DEV ? 'authenticated' : 'loading');
  const [docHtml, setDocHtml] = useState<string | null>(null);

  useEffect(() => {
    if (sessionState !== 'authenticated') {
      setDocHtml(null);
      return;
    }

    let active = true;
    void import('./redoc-spec.html?raw')
      .then((mod) => {
        if (active) setDocHtml(mod.default);
      })
      .catch(() => {
        if (active) setDocHtml(null);
      });
    return () => {
      active = false;
    };
  }, [sessionState]);

  useEffect(() => {
    if (import.meta.env.DEV || !supabase) {
      if (!import.meta.env.DEV) setSessionState('unconfigured');
      return;
    }

    let active = true;

    void supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return;
      setSessionState(error || !data.session ? 'anonymous' : 'authenticated');
    }).catch(() => {
      if (active) setSessionState('anonymous');
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (active) setSessionState(session ? 'authenticated' : 'anonymous');
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  if (sessionState === 'unconfigured') return <ConfigurationError />;
  if (sessionState === 'loading') return <main className="contract-auth-page" aria-busy="true"><TypographyText>Checking session...</TypographyText></main>;
  if (sessionState === 'anonymous') {
    return <Navigate to="/signin?redirect=%2Fdocs" replace />;
  }
  if (!docHtml) {
    return <main className="contract-auth-page" aria-busy="true"><TypographyText>Loading documentation...</TypographyText></main>;
  }

  return (
    <iframe
      srcDoc={docHtml}
      title="SPMIS API documentation"
      className="contract-docs-frame"
    />
  );
}
