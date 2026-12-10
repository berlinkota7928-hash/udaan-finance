import { WebsiteCmsConfig } from '../types/loan';

export function shouldShowPartners(cms: WebsiteCmsConfig): boolean {
  return cms.showLendingPartners === true;
}

export function shouldShowRbi(cms: WebsiteCmsConfig): boolean {
  return cms.showRbiMentions === true;
}

export function isZeroProcessingFeeActive(cms: WebsiteCmsConfig): boolean {
  return cms.zeroProcessingFeeMode !== false;
}

export function getEffectiveFeePcts(cms: WebsiteCmsConfig): {
  primeFeePct: number;
  standardFeePct: number;
  gstPct: number;
} {
  if (isZeroProcessingFeeActive(cms)) {
    return { primeFeePct: 0, standardFeePct: 0, gstPct: 0 };
  }
  return {
    primeFeePct: cms.kfsPrimeFeePct,
    standardFeePct: cms.kfsStandardFeePct,
    gstPct: cms.kfsGstPct,
  };
}

/**
 * Dynamically sanitizes any customer-facing copy (stored CMS copy, FAQs, timeline text,
 * notifications, PDFs, or cards) according to the 3 Admin master toggles:
 * 1) showLendingPartners (OFF -> hides all "Lending Partner" / "8 Banks" / bank names)
 * 2) showRbiMentions (OFF -> hides every "RBI" reference across English & Hindi)
 * 3) zeroProcessingFeeMode (ON -> converts processing fee mentions to ₹0 Zero Processing Fee)
 */
export function sanitizeCustomerCopy(
  input: string | undefined | null,
  cms: WebsiteCmsConfig
): string {
  if (!input) return '';
  let text = String(input);

  if (!shouldShowRbi(cms)) {
    text = text
      .replace(/RBI\s*-\s*regulated\s+banks?\s*(?:&|and)?\s*NBFCs?/gi, 'Authorized Digital Credit Desks')
      .replace(/RBI\s*-\s*regulated/gi, 'Authorized')
      .replace(/RBI\s+Regulated/gi, 'Authorized')
      .replace(/RBI\s*-\s*Aligned/gi, 'Authorized & Secure')
      .replace(/RBI\s+Aligned/gi, 'Authorized & Secure')
      .replace(/RBI\s*-?\s*Regd\.?\s*NBFC/gi, 'Authorized Financial Desk')
      .replace(/RBI\s*-?\s*Regd\.?/gi, 'Authorized')
      .replace(/RBI\s*-\s*compliant/gi, 'Transparent & Verified')
      .replace(/RBI\s+Compliant/gi, 'Transparent & Verified')
      .replace(/RBI\s*-\s*registered/gi, 'Authorized')
      .replace(/RBI\s+registered/gi, 'Authorized')
      .replace(/RBI\s*-\s*licensed/gi, 'Authorized')
      .replace(/RBI\s+licensed/gi, 'Authorized')
      .replace(/RBI\s*-\s*Partnered/gi, 'Authorized')
      .replace(/RBI\s+Partnered/gi, 'Authorized')
      .replace(/RBI\s+Digital\s+Lending\s+Directions\s+Compliance/gi, 'Digital Lending Transparency Charter')
      .replace(/RBI\s+Digital\s+Lending/gi, 'Digital Lending')
      .replace(/RBI\s+Integrated\s+Ombudsman\s+Scheme/gi, 'Senior Nodal Grievance Escalation Desk')
      .replace(/RBI\s+Ombudsman\s+CMS\s+portal\s*\(cms\.rbi\.org\.in\)/gi, 'Senior Nodal Grievance Escalation Desk')
      .replace(/RBI\s+Ombudsman/gi, 'Senior Grievance Desk')
      .replace(/RBI\s+Fair\s+Practices\s+Code/gi, 'Fair Practices & Transparency Code')
      .replace(/RBI\s+Key\s+Fact\s+Statement\s*\(KFS\)/gi, 'Key Fact Statement (KFS)')
      .replace(/RBI\s+Key\s+Fact\s+Statement/gi, 'Key Fact Statement (KFS)')
      .replace(/RBI\s+Account\s+Aggregator/gi, 'Account Aggregator')
      .replace(/RBI\s+KFS/gi, 'Key Fact Statement (KFS)')
      .replace(/RBI\s+Zero\s+Penalty/gi, 'Zero Foreclosure Penalty')
      .replace(/RBI\s+norms/gi, 'standard guidelines')
      .replace(/8\s*-?\s*RBI\s+banks?/gi, 'Authorized Credit Desk')
      .replace(/RBI\s*-?\s*पंजीकृत\s*/g, 'अधिकृत ')
      .replace(/RBI\s+पार्टनर\s+बैंकों?/g, 'क्रेडिट डेस्क')
      .replace(/RBI\s+मानक\s*/g, 'पारदर्शी ')
      .replace(/RBI\s+लेंडिंग\s*/g, 'डिजिटल लोन ')
      .replace(/RBI\s+डिजिटल\s+लेंडिंग\s*/g, 'डिजिटल लोन ')
      .replace(/RBI\s+इंटीग्रेटेड\s+ओम्बड्समैन\s+पोर्टल\s*\(cms\.rbi\.org\.in\)/g, 'सीनियर नोडल ग्रिवांस डेस्क')
      .replace(/RBI\s+एस्केलेशन/g, 'सीनियर एस्केलेशन')
      .replace(/RBI\s+नियमों/g, 'मानक नियमों')
      .replace(/cms\.rbi\.org\.in/gi, 'creditdesk@udaanloan.in')
      .replace(/\bRBI\b\s*/gi, '');
  }

  if (!shouldShowPartners(cms)) {
    text = text
      .replace(/TVS\s+Credit\s*\/\s*HDFC\s*\/\s*Bajaj/gi, 'Authorized Digital Underwriting Desk')
      .replace(/TVS\s*(?:&|&amp;|and)\s*Home\s*Credit/gi, 'Mobility & Two-Wheeler Desk')
      .replace(/Aditya Birla Capital|Aditya Birla Finance Limited|Aditya Birla|\bABFL\b/gi, 'Prime Credit Desk')
      .replace(/Axis Bank/gi, 'Prime Credit Desk')
      .replace(/Bajaj Finserv|\bBajaj\b/gi, 'Flexible Line Desk')
      .replace(/Piramal Finance|\bPiramal\b/gi, 'Inclusion Credit Desk')
      .replace(/Muthoot Finance|\bMuthoot\b/gi, 'Fast Credit Desk')
      .replace(/Si Creva Capital NBFC|Si Creva Capital|Si Creva/gi, 'Instant Credit Desk')
      .replace(/Home Credit India|Home Credit/gi, 'First-Time Credit Desk')
      .replace(/TVS Credit Services|TVS Credit/gi, 'Asset Credit Desk')
      .replace(/8\s+Tier-1\s+lenders?:?\s*[^—.\n]+/gi, 'Direct Digital Credit Underwriting')
      .replace(/8\s+Tier-1\s+Banks?\s*(?:&|and)?\s*NBFCs?/gi, 'Direct Digital Credit Desk')
      .replace(/8\s+Authorized\s+Lending\s+Partners/gi, 'Authorized Digital Credit Desk')
      .replace(/8\s+Direct\s+Lending\s+Partners/gi, 'Direct Digital Credit Desk')
      .replace(/Official\s+Lending\s+Partners?/gi, 'Official Credit Desk')
      .replace(/Authorized\s+Lending\s+Partners?/gi, 'Udaan Finance Credit Desk')
      .replace(/Lending\s+Partner\s+Desk/gi, 'Underwriting Credit Desk')
      .replace(/Lending\s+Partners?/gi, 'Credit Desk')
      .replace(/Partner\s+Banks?(?:\s*\/\s*NBFCs?)?/gi, 'Credit Underwriting Desk')
      .replace(/Partner\s+NBFCs?/gi, 'Credit Desk')
      .replace(/Preferred\s+Partner/gi, 'Credit Desk Routing')
      .replace(/Partner\s+Match/gi, 'Credit Assessment')
      .replace(/Partner\s+Login/gi, 'Credit Desk Login')
      .replace(/1\s+best\s+partner/gi, 'our direct credit desk')
      .replace(/8\s+Banks/gi, 'Direct Desk')
      .replace(/हमारे\s+8\s+पार्टनर\s+बैंक/g, 'उड़ान फाइनेंस क्रेडिट डेस्क')
      .replace(/8\s+पार्टनर\s+बैंकों/g, 'आंतरिक क्रेडिट डेस्क')
      .replace(/पार्टनर\s+बैंकों?(?:\s*\/\s*NBFC)?/g, 'क्रेडिट डेस्क')
      .replace(/लेंडिंग\s+पार्टनर्स?/g, 'क्रेडिट डेस्क')
      .replace(/पार्टनर\s+डेस्क/g, 'क्रेडिट डेस्क')
      .replace(/बैंक\s+लॉगिन/g, 'क्रेडिट डेस्क')
      .replace(/सही\s+बैंक/g, 'सीधे क्रेडिट डेस्क');
  }

  if (isZeroProcessingFeeActive(cms)) {
    text = text
      .replace(/Processing\s+Fee\s*\(\s*\d+(?:\.\d+)?%\s*\)\s*\+\s*\d+%\s*GST/gi, '₹0 Processing Fee (Zero Fee Offer)')
      .replace(/3%\s*\+\s*18%\s*GST\s*processing\s*fee/gi, '₹0 Zero Processing Fee')
      .replace(/3%\s*\+\s*18%\s*GST/gi, '₹0 Fee')
      .replace(/Standard\s+processing\s+fee\s+applies/gi, '₹0 Zero Processing Fee on all approved loans')
      .replace(/प्रोसेसिंग\s+फीस\s*\(\s*\d+(?:\.\d+)?%\s*\+\s*\d+%\s*GST\s*\)/g, '₹0 प्रोसेसिंग फीस (Zero Processing Fee)')
      .replace(/प्रोसेसिंग\s+चार्ज\s+केवल\s+लोन\s+सैंक्शन\s+के\s+बाद\s+ही\s+काटे\s+जाते\s+हैं/g, 'सभी लोन पर ₹0 प्रोसेसिंग फीस (Zero Processing Fee) लागू है');
  }

  return text
    .replace(/·\s*·/g, '·')
    .replace(/\s{2,}/g, ' ')
    .trim();
}
