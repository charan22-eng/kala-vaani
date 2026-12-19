// Check release inputs without printing any secret values or contacting external services.
function check(env, target) {
  const issues = [];
  const required = name => {
    const value = (env[name] || '').trim();
    if (!value || /placeholder|your[-_]|example\.com|localhost|127\.0\.0\.1|\[YOUR-PASSWORD\]/i.test(value))
      issues.push(name);
    return value;
  };
  const endpoint = (name, schemes = ['https:']) => {
    try {
      const url = new URL(required(name));
      if (!schemes.includes(url.protocol) || !url.hostname || url.hash ||
        (url.protocol === 'https:' && (url.username || url.password || url.search))) issues.push(name);
    } catch { issues.push(name); }
  };
  if (target !== 'mobile') {
    for (const key of ['DATABASE_URL','DIRECT_URL']) endpoint(key,['postgresql:','postgres:']);
    endpoint('PUBLIC_API_URL');
    if (!(env.PUBLIC_API_URL || '').replace(/\/$/,'').endsWith('/'+(env.API_PREFIX || 'api/v1'))) issues.push('PUBLIC_API_URL');
    endpoint('SUPABASE_URL');
    required('SUPABASE_SERVICE_ROLE_KEY');
    required('SUPABASE_JWT_SECRET');
    if (env.ENABLE_SWAGGER === 'true') issues.push('ENABLE_SWAGGER');
    if (env.RAZORPAY_KEY_ID || env.RAZORPAY_KEY_SECRET || target === 'full') {
      if (!required('RAZORPAY_KEY_ID').startsWith('rzp_live_')) issues.push('RAZORPAY_KEY_ID');
      required('RAZORPAY_KEY_SECRET');
      required('RAZORPAY_WEBHOOK_SECRET');
      if (target === 'full') {
        try {
          const linked = Object.entries(JSON.parse(required('RAZORPAY_LINKED_ACCOUNTS')));
          if (!linked.length || linked.some(([,v]) => typeof v !== 'string' || !v.startsWith('acc_'))) issues.push('RAZORPAY_LINKED_ACCOUNTS');
        } catch { issues.push('RAZORPAY_LINKED_ACCOUNTS'); }
      }
    }
    if (target === 'full') {
      for (const name of ['GEMINI_API_KEY','OPENAI_API_KEY','SHIPROCKET_WEBHOOK_TOKEN']) required(name);
    }
  }
  if (target !== 'server') {
    endpoint('EXPO_PUBLIC_API_URL');
    endpoint('EXPO_PUBLIC_SUPABASE_URL');
    const anon = required('EXPO_PUBLIC_SUPABASE_ANON_KEY');
    if (anon.startsWith('sb_secret_') || anon === env.SUPABASE_SERVICE_ROLE_KEY) issues.push('EXPO_PUBLIC_SUPABASE_ANON_KEY');
    if (target === 'full' && env.SUPABASE_URL !== env.EXPO_PUBLIC_SUPABASE_URL) issues.push('EXPO_PUBLIC_SUPABASE_URL');
    if (target === 'full' && (env.PUBLIC_API_URL || '').replace(/\/v1\/?$/,'') !==
        (env.EXPO_PUBLIC_API_URL || '').replace(/\/v1\/?$/,'').replace(/\/$/,'')) issues.push('EXPO_PUBLIC_API_URL');
  }
  return [...new Set(issues)];
}
if (require.main === module) {
  const target = process.argv[2] || 'full';
  if (!['server','mobile','full'].includes(target)) throw Error('Expected server, mobile or full');
  if (target === 'mobile' && process.env.EAS_BUILD_PROFILE && process.env.EAS_BUILD_PROFILE !== 'production') process.exit(0);
  const issues = check(process.env,target);
  if (issues.length) {
    console.error('Missing or invalid release settings — ' + issues.join(', '));
    process.exitCode = 1;
  } else console.log('Release settings present. Live connectivity must be verified separately.');
}
module.exports = { check };
