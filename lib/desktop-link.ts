/** What /auth/desktop passes on to the SnapWrap desktop app after a sign-in in the browser. No imports: the tests load this file directly. */

const CODE_PATTERN = /^[A-Za-z0-9._~-]{8,300}$/;

/**
 * The snapwrap:// link to open for what the sign-in brought back (the page's ?query), or null when there is nothing to pass on.
 * Only a well-formed code, or a bare "it failed" marker, is ever put into the link: no text from the address is repeated.
 */
export function desktopBounce(search: string): string | null {
    const params = new URLSearchParams(search);
    if (params.has('error')) return 'snapwrap://auth?error=1';
    const code = params.get('code');
    return code && CODE_PATTERN.test(code) ? `snapwrap://auth?code=${code}` : null;
}
