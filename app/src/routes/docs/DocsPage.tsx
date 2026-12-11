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

const SRCDOC_HISTORY_SHIM =
  '<script>(function(){var h=window.History&&window.History.prototype;if(!h)return;var r=h.replaceState,p=h.pushState;h.replaceState=function(){try{return r.apply(this,arguments)}catch(e){}};h.pushState=function(){try{return p.apply(this,arguments)}catch(e){}}})();</script>';

function injectSrcDocHistoryShim(html: string): string {
  return html.includes('<head>')
    ? html.replace('<head>', `<head>${SRCDOC_HISTORY_SHIM}`)
    : `${SRCDOC_HISTORY_SHIM}${html}`;
}

function DocsLoadError() {
  return (
    <main className="contract-auth-page" role="alert">
      <Card className="contract-auth-card">
        <CardContent>
          <TypographyHeading level={1}>Documentation unavailable</TypographyHeading>
          <TypographyText variant="muted">Unable to load the API documentation. Refresh the page to try again.</TypographyText>
        </CardContent>
      </Card>
    </main>
  );
}

export default function DocsPage() {
  const [sessionState, setSessionState] = useState<
    'loading' | 'authenticated' | 'anonymous' | 'unconfigured'
  >(import.meta.env.DEV ? 'authenticated' : 'loading');
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [docHtml, setDocHtml] = useState<string | null>(null);
  const [docError, setDocError] = useState(false);

  useEffect(() => {
    if (import.meta.env.DEV || !supabase) {
      if (!import.meta.env.DEV) setSessionState('unconfigured');
      return;
    }

    let active = true;

    void supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return;
      if (error || !data.session?.access_token) {
        setAccessToken(null);
        setSessionState('anonymous');
      } else {
        setAccessToken(data.session.access_token);
        setSessionState('authenticated');
      }
    }).catch(() => {
      if (active) {
        setAccessToken(null);
        setSessionState('anonymous');
      }
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      if (session?.access_token) {
        setAccessToken(session.access_token);
        setSessionState('authenticated');
      } else {
        setAccessToken(null);
        setSessionState('anonymous');
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (sessionState !== 'authenticated') {
      setDocHtml(null);
      setDocError(false);
      return;
    }
    if (!import.meta.env.DEV && !accessToken) {
      return;
    }

    let active = true;
    setDocError(false);

    const headers: HeadersInit = accessToken ? { Authorization: `Bearer ${accessToken}` } : {};

    void fetch(new URL('/api/docs', window.location.origin), { headers })
      .then(async (response) => {
        if (!active) return;
        if (response.status === 401 || response.status === 403) {
          setDocHtml(null);
          setSessionState('anonymous');
          return;
        }
        if (!response.ok) {
          setDocError(true);
          return;
        }
        const html = await response.text();
        if (active) setDocHtml(injectSrcDocHistoryShim(html));
      })
      .catch(() => {
        if (active) {
          setDocError(true);
        }
      });

    return () => {
      active = false;
    };
  }, [sessionState, accessToken]);

  if (sessionState === 'unconfigured') return <ConfigurationError />;
  if (sessionState === 'loading') return <main className="contract-auth-page" aria-busy="true"><TypographyText>Checking session...</TypographyText></main>;
  if (sessionState === 'anonymous') {
    return <Navigate to="/signin?redirect=%2Fdocs" replace />;
  }
  if (docError) return <DocsLoadError />;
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
