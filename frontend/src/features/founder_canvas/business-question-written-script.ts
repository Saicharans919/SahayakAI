// A small written-language hint, not a transliterator or a route. A full
// customer-about clause can ask for clarification independent of UI locale.
// Keep words like avunu, kadhu, telusu and nahi out of this positive proof.
const customerAbout = [
  /^(?:(?:na|naa|ma|maa|mana|నా|మా|మన) )?(?:first|modati|modhati|toli|tholi|మొదటి|తొలి)[ -](?:customer|buyer|konevaari|konevaru|కస్టమర్‌?|కొనేవారి) (?:gurinchi|gurunchi|vishayamlo|గురించి|విషయంలో) (?:(?:ippudu|ipudu|ఇప్పుడు) )?(?:(?:em|eem|emi|ఏం|ఏమి) (?:cheyali|cheyyali|cheyaali|cheyyaali|చేయాలి|చెయ్యాలి)|(?:help|sayam|saayam|sahayam|సాయం|సహాయం) (?:kavali|kaavali|కావాలి))[.?!]?$/iu,
  /^(?:(?:mere|mera|hamare|humare|mujhe|मेरे|हमारे|मुझे) )?(?:first|pehle|pehla|pahle|pahla|पहले|पहला)[ -](?:customer|buyer|grahak|graahak|kharidar|khareedar|ग्राहक|खरीदार) (?:ke|के) (?:baare|bare|बारे) (?:mein|me|main|में) (?:(?:ab|अब) )?(?:(?:kya|क्या) (?:karun|karu|karoon|karen|karein|karna chahiye|करूँ|करूं|करें|करना चाहिए)|(?:help|madad|मदद) (?:chahiye|chahie|चाहिए))[.?!।]?$/iu,
];

export function asksAboutCustomerInRomanizedText(probe: string): boolean {
  // Existing native-script patterns remain authoritative for all-native text.
  // The caller passes a comparison copy; the accepted input is never replaced.
  return /[a-z]/iu.test(probe) && customerAbout.some(rule => rule.test(probe));
}
