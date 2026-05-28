const xml2js = require('xml2js');

const MAX_XML_BYTES = 1024 * 1024; // 1 MiB

/**
 * Parse the ACORD-style XML claim feed that body shops and TPAs push to us.
 * Rejects DOCTYPE / ENTITY declarations (XXE) and oversized payloads.
 */
async function parseClaimXml(xmlString) {
  if (typeof xmlString !== 'string') {
    throw new Error('xml payload must be a string');
  }
  if (Buffer.byteLength(xmlString, 'utf8') > MAX_XML_BYTES) {
    throw new Error('xml payload too large');
  }
  if (/<!DOCTYPE/i.test(xmlString) || /<!ENTITY/i.test(xmlString)) {
    throw new Error('xml DOCTYPE/ENTITY declarations are not allowed');
  }
  const parser = new xml2js.Parser({
    explicitArray: false,
    xmlns: false,
  });
  return parser.parseStringPromise(xmlString);
}

module.exports = { parseClaimXml };
