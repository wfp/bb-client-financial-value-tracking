export class TokenNotFoundException extends Error {
  constructor(param: { address: string } | { id: string }) {
        super(`No token ID found: ${param}`);
        this.name = TokenNotFoundException.name;
    }
}
