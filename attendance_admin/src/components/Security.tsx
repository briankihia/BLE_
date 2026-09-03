import React, { useEffect, useState } from 'react';
import { getSecurityData, type SecurityData } from '../services/api';

export const Security: React.FC = () => {
  const [secData, setSecData] = useState<SecurityData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getSecurityData().then((res) => {
      setSecData(res);
      setLoading(false);
    });
  }, []);

  if (loading || !secData) {
    return <div style={{ padding: '32px', fontFamily: 'monospace' }}>Loading Security Registry...</div>;
  }

  return (
    <>
      <div className="section-title">Security &amp; integrity</div>
      <div className="section-sub">
        Everything the verification pipeline rejected or flagged, and why.
      </div>
      <div className="grid-3">
        <div className="panel">
          <div className="kpi-label">Unverified Biometric Attempts</div>
          <div className="kpi-value" style={{ color: secData.kpis.deviceBinding > 0 ? 'var(--rust)' : 'var(--emerald)' }}>
            {secData.kpis.deviceBinding}
          </div>
          <div className={`kpi-delta ${secData.kpis.deviceBinding > 0 ? 'down' : 'up'}`}>
            {secData.kpis.deviceBinding > 0 ? 'Requires identity check' : '✓ No pending flags'}
          </div>
        </div>
        <div className="panel">
          <div className="kpi-label">Geofence / Location Mismatches</div>
          <div className="kpi-value" style={{ color: 'var(--amber)' }}>
            {secData.kpis.geofence}
          </div>
          <div className="kpi-delta flat">Proximity within threshold</div>
        </div>
        <div className="panel">
          <div className="kpi-label">Premature / Early Departures</div>
          <div className="kpi-value" style={{ color: secData.kpis.staleTokens > 0 ? 'var(--amber)' : 'var(--emerald)' }}>
            {secData.kpis.staleTokens}
          </div>
          <div className={`kpi-delta ${secData.kpis.staleTokens > 0 ? 'down' : 'up'}`}>
            {secData.kpis.staleTokens > 0 ? 'Missed heartbeat or checkout' : '✓ Full presence maintained'}
          </div>
        </div>
      </div>
      <div className="panel">
        <div className="panel-head">
          <div className="panel-title">
            Flagged incidents<span className="n">/ real-time audit log</span>
          </div>
        </div>
        <div id="alertsList">
          {secData.alerts.length === 0 ? (
            <div style={{ padding: '32px', textAlign: 'center', color: 'var(--ink-faint)', fontStyle: 'italic' }}>
              ✓ No security violations or flagged incidents detected. All check-ins verified successfully.
            </div>
          ) : (
            secData.alerts.map((a, i) => (
              <div className="alert-row" key={i}>
                <div className={`alert-sev ${a.sev}`}></div>
                <div>
                  <div className="alert-text">{a.text}</div>
                  <div className="alert-meta">{a.meta}</div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </>
  );
};
