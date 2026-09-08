import type { Address } from "viem";
import { Mutex } from "async-mutex";

import { ClientService } from "./client";
import type { Logger } from "../logger";

/** Strategy interface for custom nonce management (e.g. database-backed) */
export interface NonceStrategy {
  getNextNonce(address: Address): Promise<number>;
  isAddressBlocked(address: Address): Promise<boolean>;
  onTransactionFailed(address: Address, reason: string): Promise<void>;
  deleteNonceRecord(address: Address): Promise<void>;
}

export interface NonceServiceConfig {
  clientService: ClientService;
  strategy?: NonceStrategy;
  logger?: Logger;
}

export class NonceService {
  private readonly mutexes = new Map<string, Mutex>();
  private readonly clientService: ClientService;
  private readonly strategy?: NonceStrategy;
  private readonly logger?: Logger;

  constructor(config: NonceServiceConfig) {
    this.clientService = config.clientService;
    this.strategy = config.strategy;
    this.logger = config.logger;
  }

  async getNextNonce(address: Address): Promise<number> {
    this.logger?.debug?.("service.nonce.getNextNonce::called", { address });
    if (this.strategy) {
      this.logger?.log?.("service.nonce.getNextNonce::fallback", { message: "Handing off getNextNonce call to backend strategy", address });
      return this.strategy.getNextNonce(address);
    }
    const key = address.toLowerCase();
    const mutex = this.getMutex(key);

    try {
      return await mutex.runExclusive(async () => {
        const startTime = Date.now();

        const count = await this.clientService.getPublicClient().getTransactionCount({ address });
        const nonce = Number(count);

        const duration = Date.now() - startTime;
        this.logger?.debug?.("service.nonce.getNextNonce::completed", { address, nonce, duration });
        return nonce;
      });
    } finally {
      if (!mutex.isLocked()) this.mutexes.delete(key);
    }
  }

  async isAddressBlocked(address: Address): Promise<boolean> {
    this.logger?.debug?.("service.nonce.isAddressBlocked::called", { address });
    if (this.strategy) {
      this.logger?.log?.("service.nonce.isAddressBlocked::fallback", { message: "Handing off isAddressBlocked call to backend strategy", address });
      return this.strategy.isAddressBlocked(address);
    }
    this.logger?.debug?.("service.nonce.isAddressBlocked::fallback", { address });
    return false;
  }

  async onTransactionFailed(address: Address, reason: string) {
    this.logger?.debug?.("service.nonce.onTransactionFailed::called", { address, reason });
  if (this.strategy) {
    this.logger?.log?.("service.nonce.onTransactionFailed::fallback", { message: "Handing off onTransactionFailed call to backend strategy", address, reason });
    return this.strategy.onTransactionFailed(address, reason);
  }
    this.logger?.warn?.("service.nonce.onTransactionFailed::fallback", { message: "Transaction failed, nonce may be desynced", address, reason });
  }

  async deleteNonceRecord(address: Address) {
    this.logger?.debug?.("service.nonce.deleteNonceRecord::called", { address });
  if (this.strategy) {
    this.logger?.log?.("service.nonce.deleteNonceRecord::fallback", { message: "Handing off deleteNonceRecord call to backend strategy", address });
    return this.strategy.deleteNonceRecord(address);
  }
    this.logger?.warn?.("service.nonce.deleteNonceRecord::fallback", { message: "Unable to delete nonce for the selected blockchain nonce strategy", address });
  }

  private getMutex(strAddress: string): Mutex {
    const key = strAddress.toLowerCase();
    if (!this.mutexes.has(key)) this.mutexes.set(key, new Mutex());
    return this.mutexes.get(key)!;
  }
}
