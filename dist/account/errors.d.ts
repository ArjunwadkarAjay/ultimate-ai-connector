/** The user has to sign in (no saved sign-in, or it expired). Call `signIn()` from a click. */
export declare class SignInRequiredError extends Error {
    readonly provider: string;
    constructor(provider: string, message?: string);
}
/** The provider cannot be used here, or the app or user must set something up first. */
export declare class AccountSetupError extends Error {
    readonly provider: string;
    constructor(provider: string, message: string);
}
/** The user closed the sign-in window or declined access. */
export declare class SignInCancelledError extends Error {
    readonly provider: string;
    constructor(provider: string, message?: string);
}
