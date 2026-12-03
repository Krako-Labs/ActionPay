import {publicStatusText} from './hsp-payment-poll.mjs';

// Official Gateway appendix documents {code,msg,data}; captured submit_payment
// schema exposes the forwarded Gateway response only under its own data member.
// This narrow path is a documentation-based adapter, not an observed live rejection.
export function gatewaySubmissionError(result) {
 if (!result || typeof result !== 'object' || Array.isArray(result) ||
     Object.keys(result).sort().join(',') !== 'data') return null;
 const envelope = result.data;
 if (!envelope || typeof envelope !== 'object' || Array.isArray(envelope) ||
     Object.keys(envelope).sort().join(',') !== 'code,data,msg' ||
     !Number.isSafeInteger(envelope.code) || typeof envelope.msg !== 'string') return null;
 if (envelope.code === 0) return null;
 return {source: 'SUBMIT_PAYMENT_GATEWAY_DATA', code: envelope.code,
  message: publicStatusText(envelope.msg)};
}
