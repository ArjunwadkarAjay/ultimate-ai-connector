/** The user has to sign in (no saved sign-in, or it expired). Call `signIn()` from a click. */
export class SignInRequiredError extends Error {
    provider;
    constructor(provider, message = `Sign in with ${provider} first: call signIn() from a click or tap.`) {
        super(message);
        this.provider = provider;
        this.name = 'SignInRequiredError';
    }
}
/** The provider cannot be used here, or the app or user must set something up first. */
export class AccountSetupError extends Error {
    provider;
    constructor(provider, message) {
        super(message);
        this.provider = provider;
        this.name = 'AccountSetupError';
    }
}
/** The user closed the sign-in window or declined access. */
export class SignInCancelledError extends Error {
    provider;
    constructor(provider, message = `Sign-in with ${provider} was cancelled.`) {
        super(message);
        this.provider = provider;
        this.name = 'SignInCancelledError';
    }
}
//# sourceMappingURL=errors.js.map