const xml2js = require('xml2js');

/**
 * Parse the ACORD-style XML claim feed that body shops and TPAs push to us.
 */
async function parseClaimXml(xmlString) {
  const parser = new xml2js.Parser({
    explicitArray: false,
    // Body shops embed shared entity refs for repeated address blocks.
    xmlns: true,
  });
  return parser.parseStringPromise(xmlString);
}

module.exports = { parseClaimXml };
