//////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////
// ExpiringToken
//////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////

export const expiringTokenAbi = [
    {
        type: 'constructor',
        inputs: [
            { name: '_name', internalType: 'string', type: 'string' },
            { name: '_symbol', internalType: 'string', type: 'string' },
            { name: '_decimals', internalType: 'uint8', type: 'uint8' },
            { name: '_org', internalType: 'address', type: 'address' },
            { name: 'validFrom', internalType: 'uint256', type: 'uint256' },
            { name: 'validUntil', internalType: 'uint256', type: 'uint256' },
        ],
        stateMutability: 'nonpayable',
    },
    {
        type: 'event',
        anonymous: false,
        inputs: [
            { name: 'owner', internalType: 'address', type: 'address', indexed: true },
            { name: 'spender', internalType: 'address', type: 'address', indexed: true },
            { name: 'value', internalType: 'uint256', type: 'uint256', indexed: false },
        ],
        name: 'Approval',
    },
    {
        type: 'event',
        anonymous: false,
        inputs: [{ name: 'editState', internalType: 'bool', type: 'bool', indexed: false }],
        name: 'EditStateChange',
    },
    {
        type: 'event',
        anonymous: false,
        inputs: [
            { name: 'minted', internalType: 'int256', type: 'int256', indexed: false },
            { name: 'burned', internalType: 'int256', type: 'int256', indexed: false },
        ],
        name: 'GlobalAccountingEdited',
    },
    {
        type: 'event',
        anonymous: false,
        inputs: [{ name: 'metadata', internalType: 'string', type: 'string', indexed: false }],
        name: 'MetadataChange',
    },
    {
        type: 'event',
        anonymous: false,
        inputs: [
            { name: 'role', internalType: 'bytes32', type: 'bytes32', indexed: true },
            { name: 'minted', internalType: 'int256', type: 'int256', indexed: false },
            { name: 'burned', internalType: 'int256', type: 'int256', indexed: false },
            { name: 'spendIn', internalType: 'int256', type: 'int256', indexed: false },
            { name: 'spendOut', internalType: 'int256', type: 'int256', indexed: false },
            { name: 'adjustIn', internalType: 'int256', type: 'int256', indexed: false },
            { name: 'adjustOut', internalType: 'int256', type: 'int256', indexed: false },
        ],
        name: 'RoleAccountingEdited',
    },
    {
        type: 'event',
        anonymous: false,
        inputs: [
            { name: 'from', internalType: 'address', type: 'address', indexed: true },
            { name: 'to', internalType: 'address', type: 'address', indexed: true },
            { name: 'value', internalType: 'uint256', type: 'uint256', indexed: false },
        ],
        name: 'Transfer',
    },
    {
        type: 'event',
        anonymous: false,
        inputs: [
            { name: 'validFrom', internalType: 'uint256', type: 'uint256', indexed: false },
            { name: 'validUntil', internalType: 'uint256', type: 'uint256', indexed: false },
        ],
        name: 'UpdatedValidity',
    },
    {
        type: 'function',
        inputs: [
            { name: 'owner', internalType: 'address', type: 'address' },
            { name: 'spender', internalType: 'address', type: 'address' },
        ],
        name: 'allowance',
        outputs: [{ name: '', internalType: 'uint256', type: 'uint256' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [
            { name: 'spender', internalType: 'address', type: 'address' },
            { name: 'amount', internalType: 'uint256', type: 'uint256' },
        ],
        name: 'approve',
        outputs: [{ name: '', internalType: 'bool', type: 'bool' }],
        stateMutability: 'nonpayable',
    },
    {
        type: 'function',
        inputs: [{ name: 'account', internalType: 'address', type: 'address' }],
        name: 'balanceOf',
        outputs: [{ name: '', internalType: 'uint256', type: 'uint256' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [
            { name: 'account', internalType: 'address', type: 'address' },
            { name: 'amount', internalType: 'uint256', type: 'uint256' },
        ],
        name: 'burn',
        outputs: [{ name: '', internalType: 'bool', type: 'bool' }],
        stateMutability: 'nonpayable',
    },
    {
        type: 'function',
        inputs: [{ name: '_newOrganization', internalType: 'address', type: 'address' }],
        name: 'changeOrganization',
        outputs: [],
        stateMutability: 'nonpayable',
    },
    {
        type: 'function',
        inputs: [],
        name: 'decimals',
        outputs: [{ name: '', internalType: 'uint8', type: 'uint8' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [
            { name: 'spender', internalType: 'address', type: 'address' },
            { name: 'subtractedValue', internalType: 'uint256', type: 'uint256' },
        ],
        name: 'decreaseAllowance',
        outputs: [{ name: '', internalType: 'bool', type: 'bool' }],
        stateMutability: 'nonpayable',
    },
    {
        type: 'function',
        inputs: [{ name: '_editing', internalType: 'bool', type: 'bool' }],
        name: 'edit',
        outputs: [],
        stateMutability: 'nonpayable',
    },
    {
        type: 'function',
        inputs: [
            { name: 'sender', internalType: 'address', type: 'address' },
            { name: 'recipient', internalType: 'address', type: 'address' },
            { name: 'amount', internalType: 'uint256', type: 'uint256' },
            { name: 'checkValidity', internalType: 'bool', type: 'bool' },
            { name: 'isAdjust', internalType: 'bool', type: 'bool' },
        ],
        name: 'forceTransfer',
        outputs: [{ name: '', internalType: 'bool', type: 'bool' }],
        stateMutability: 'nonpayable',
    },
    {
        type: 'function',
        inputs: [],
        name: 'globalAccounting',
        outputs: [
            { name: 'minted', internalType: 'int256', type: 'int256' },
            { name: 'burned', internalType: 'int256', type: 'int256' },
        ],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [
            { name: 'spender', internalType: 'address', type: 'address' },
            { name: 'addedValue', internalType: 'uint256', type: 'uint256' },
        ],
        name: 'increaseAllowance',
        outputs: [{ name: '', internalType: 'bool', type: 'bool' }],
        stateMutability: 'nonpayable',
    },
    {
        type: 'function',
        inputs: [],
        name: 'isEditing',
        outputs: [{ name: '', internalType: 'bool', type: 'bool' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [],
        name: 'isValid',
        outputs: [{ name: '', internalType: 'bool', type: 'bool' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [],
        name: 'metadata',
        outputs: [{ name: '', internalType: 'string', type: 'string' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [
            { name: 'account', internalType: 'address', type: 'address' },
            { name: 'amount', internalType: 'uint256', type: 'uint256' },
        ],
        name: 'mint',
        outputs: [{ name: '', internalType: 'bool', type: 'bool' }],
        stateMutability: 'nonpayable',
    },
    {
        type: 'function',
        inputs: [],
        name: 'name',
        outputs: [{ name: '', internalType: 'string', type: 'string' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [],
        name: 'organization',
        outputs: [{ name: '', internalType: 'address', type: 'address' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [{ name: 'userRole', internalType: 'bytes32', type: 'bytes32' }],
        name: 'roleAccounting',
        outputs: [
            { name: 'minted', internalType: 'int256', type: 'int256' },
            { name: 'burned', internalType: 'int256', type: 'int256' },
            { name: 'spendIn', internalType: 'int256', type: 'int256' },
            { name: 'spendOut', internalType: 'int256', type: 'int256' },
            { name: 'adjustIn', internalType: 'int256', type: 'int256' },
            { name: 'adjustOut', internalType: 'int256', type: 'int256' },
        ],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [
            { name: '_minted', internalType: 'int256', type: 'int256' },
            { name: '_burned', internalType: 'int256', type: 'int256' },
        ],
        name: 'setGlobalAccounting',
        outputs: [],
        stateMutability: 'nonpayable',
    },
    {
        type: 'function',
        inputs: [{ name: '_metadata', internalType: 'string', type: 'string' }],
        name: 'setMetadata',
        outputs: [],
        stateMutability: 'nonpayable',
    },
    {
        type: 'function',
        inputs: [
            { name: 'userRole', internalType: 'bytes32', type: 'bytes32' },
            { name: 'minted', internalType: 'int256', type: 'int256' },
            { name: 'burned', internalType: 'int256', type: 'int256' },
            { name: 'spendIn', internalType: 'int256', type: 'int256' },
            { name: 'spendOut', internalType: 'int256', type: 'int256' },
            { name: 'adjustIn', internalType: 'int256', type: 'int256' },
            { name: 'adjustOut', internalType: 'int256', type: 'int256' },
        ],
        name: 'setRoleAccounting',
        outputs: [],
        stateMutability: 'nonpayable',
    },
    {
        type: 'function',
        inputs: [],
        name: 'symbol',
        outputs: [{ name: '', internalType: 'string', type: 'string' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [],
        name: 'totalSupply',
        outputs: [{ name: '', internalType: 'uint256', type: 'uint256' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [
            { name: 'recipient', internalType: 'address', type: 'address' },
            { name: 'amount', internalType: 'uint256', type: 'uint256' },
        ],
        name: 'transfer',
        outputs: [{ name: '', internalType: 'bool', type: 'bool' }],
        stateMutability: 'nonpayable',
    },
    {
        type: 'function',
        inputs: [
            { name: 'sender', internalType: 'address', type: 'address' },
            { name: 'recipient', internalType: 'address', type: 'address' },
            { name: 'amount', internalType: 'uint256', type: 'uint256' },
        ],
        name: 'transferFrom',
        outputs: [{ name: '', internalType: 'bool', type: 'bool' }],
        stateMutability: 'nonpayable',
    },
    {
        type: 'function',
        inputs: [
            { name: 'validFrom', internalType: 'uint256', type: 'uint256' },
            { name: 'validUntil', internalType: 'uint256', type: 'uint256' },
        ],
        name: 'updateValidity',
        outputs: [],
        stateMutability: 'nonpayable',
    },
    {
        type: 'function',
        inputs: [],
        name: 'validity',
        outputs: [
            { name: 'validFrom', internalType: 'uint256', type: 'uint256' },
            { name: 'validUntil', internalType: 'uint256', type: 'uint256' },
        ],
        stateMutability: 'view',
    },
] as const;

//////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////
// Organization
//////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////

export const organizationAbi = [
    {
        type: 'constructor',
        inputs: [
            { name: '_registrar', internalType: 'address', type: 'address' },
            { name: '_sender', internalType: 'address', type: 'address' },
        ],
        stateMutability: 'nonpayable',
    },
    {
        type: 'event',
        anonymous: false,
        inputs: [
            { name: 'from', internalType: 'address', type: 'address', indexed: true },
            { name: 'to', internalType: 'address', type: 'address', indexed: true },
            { name: 'txid', internalType: 'bytes32', type: 'bytes32', indexed: true },
            { name: 'adjustment', internalType: 'int256', type: 'int256', indexed: false },
        ],
        name: 'Adjusted',
    },
    {
        type: 'event',
        anonymous: false,
        inputs: [
            { name: 'fromRole', internalType: 'bytes32', type: 'bytes32', indexed: true },
            { name: 'toRole', internalType: 'bytes32', type: 'bytes32', indexed: true },
        ],
        name: 'AuthorizedTransfer',
    },
    { type: 'event', anonymous: false, inputs: [], name: 'Burned' },
    {
        type: 'event',
        anonymous: false,
        inputs: [{ name: 'amount', internalType: 'uint256', type: 'uint256', indexed: false }],
        name: 'BurnedUniques',
    },
    { type: 'event', anonymous: false, inputs: [], name: 'Minted' },
    { type: 'event', anonymous: false, inputs: [], name: 'MintedUniques' },
    {
        type: 'event',
        anonymous: false,
        inputs: [{ name: 'account', internalType: 'address', type: 'address', indexed: false }],
        name: 'Paused',
    },
    {
        type: 'event',
        anonymous: false,
        inputs: [
            { name: 'fromRole', internalType: 'bytes32', type: 'bytes32', indexed: true },
            { name: 'toRole', internalType: 'bytes32', type: 'bytes32', indexed: true },
        ],
        name: 'RevokedTransfer',
    },
    {
        type: 'event',
        anonymous: false,
        inputs: [
            { name: 'account', internalType: 'address', type: 'address', indexed: true },
            { name: 'organization', internalType: 'address', type: 'address', indexed: true },
            { name: 'role', internalType: 'bytes32', type: 'bytes32', indexed: true },
        ],
        name: 'RoleAdjusted',
    },
    {
        type: 'event',
        anonymous: false,
        inputs: [
            { name: 'role', internalType: 'bytes32', type: 'bytes32', indexed: true },
            { name: 'previousAdminRole', internalType: 'bytes32', type: 'bytes32', indexed: true },
            { name: 'newAdminRole', internalType: 'bytes32', type: 'bytes32', indexed: true },
        ],
        name: 'RoleAdminChanged',
    },
    {
        type: 'event',
        anonymous: false,
        inputs: [
            { name: 'role', internalType: 'bytes32', type: 'bytes32', indexed: true },
            { name: 'account', internalType: 'address', type: 'address', indexed: true },
            { name: 'sender', internalType: 'address', type: 'address', indexed: true },
        ],
        name: 'RoleGranted',
    },
    {
        type: 'event',
        anonymous: false,
        inputs: [
            { name: 'role', internalType: 'bytes32', type: 'bytes32', indexed: true },
            { name: 'account', internalType: 'address', type: 'address', indexed: true },
            { name: 'sender', internalType: 'address', type: 'address', indexed: true },
        ],
        name: 'RoleRevoked',
    },
    {
        type: 'event',
        anonymous: false,
        inputs: [
            { name: 'account', internalType: 'address', type: 'address', indexed: true },
            { name: 'tokenFrom', internalType: 'address', type: 'address', indexed: true },
            { name: 'tokenTo', internalType: 'address', type: 'address', indexed: true },
            { name: 'amountFrom', internalType: 'uint256', type: 'uint256', indexed: false },
            { name: 'amountTo', internalType: 'uint256', type: 'uint256', indexed: false },
        ],
        name: 'Swapped',
    },
    {
        type: 'event',
        anonymous: false,
        inputs: [{ name: 'token', internalType: 'address', type: 'address', indexed: true }],
        name: 'TokenAdded',
    },
    {
        type: 'event',
        anonymous: false,
        inputs: [
            { name: 'from', internalType: 'address', type: 'address', indexed: true },
            { name: 'to', internalType: 'address', type: 'address', indexed: true },
            { name: 'txid', internalType: 'bytes32', type: 'bytes32', indexed: true },
            { name: 'amount', internalType: 'uint256', type: 'uint256', indexed: false },
        ],
        name: 'Transfer',
    },
    {
        type: 'event',
        anonymous: false,
        inputs: [{ name: 'account', internalType: 'address', type: 'address', indexed: false }],
        name: 'Unpaused',
    },
    {
        type: 'function',
        inputs: [],
        name: 'DEFAULT_ADMIN_ROLE',
        outputs: [{ name: '', internalType: 'bytes32', type: 'bytes32' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [],
        name: 'ORG_ADMIN_MANAGER_ROLE',
        outputs: [{ name: '', internalType: 'bytes32', type: 'bytes32' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [],
        name: 'ORG_ADMIN_ROLE',
        outputs: [{ name: '', internalType: 'bytes32', type: 'bytes32' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [
            { name: 'txid', internalType: 'bytes32', type: 'bytes32' },
            { name: 'from', internalType: 'address', type: 'address' },
            { name: 'to', internalType: 'address', type: 'address' },
            { name: 'tokens', internalType: 'address[]', type: 'address[]' },
            { name: 'amounts', internalType: 'int256[]', type: 'int256[]' },
        ],
        name: 'adjust',
        outputs: [],
        stateMutability: 'nonpayable',
    },
    {
        type: 'function',
        inputs: [
            { name: 'account', internalType: 'address', type: 'address' },
            { name: 'role', internalType: 'bytes32', type: 'bytes32' },
        ],
        name: 'adjustUserRole',
        outputs: [],
        stateMutability: 'nonpayable',
    },
    {
        type: 'function',
        inputs: [
            { name: 'fromRole', internalType: 'bytes32', type: 'bytes32' },
            { name: 'toRole', internalType: 'bytes32', type: 'bytes32' },
        ],
        name: 'authorizeTransfer',
        outputs: [],
        stateMutability: 'nonpayable',
    },
    {
        type: 'function',
        inputs: [
            { name: 'account', internalType: 'address', type: 'address' },
            { name: 'tokens', internalType: 'address[]', type: 'address[]' },
        ],
        name: 'balanceOf',
        outputs: [{ name: '', internalType: 'uint256[]', type: 'uint256[]' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [
            { name: 'tokens', internalType: 'address[]', type: 'address[]' },
            { name: 'accounts', internalType: 'address[]', type: 'address[]' },
            { name: 'values', internalType: 'uint256[]', type: 'uint256[]' },
        ],
        name: 'burn',
        outputs: [],
        stateMutability: 'nonpayable',
    },
    {
        type: 'function',
        inputs: [
            { name: 'tokens', internalType: 'address[]', type: 'address[]' },
            { name: 'tokenIds', internalType: 'uint256[]', type: 'uint256[]' },
        ],
        name: 'burnUniques',
        outputs: [],
        stateMutability: 'nonpayable',
    },
    {
        type: 'function',
        inputs: [{ name: 'role', internalType: 'bytes32', type: 'bytes32' }],
        name: 'getRoleAdmin',
        outputs: [{ name: '', internalType: 'bytes32', type: 'bytes32' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [
            { name: 'role', internalType: 'bytes32', type: 'bytes32' },
            { name: 'index', internalType: 'uint256', type: 'uint256' },
        ],
        name: 'getRoleMember',
        outputs: [{ name: '', internalType: 'address', type: 'address' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [{ name: 'role', internalType: 'bytes32', type: 'bytes32' }],
        name: 'getRoleMemberCount',
        outputs: [{ name: '', internalType: 'uint256', type: 'uint256' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [{ name: 'index', internalType: 'uint256', type: 'uint256' }],
        name: 'getTokenAt',
        outputs: [
            { name: 'token', internalType: 'address', type: 'address' },
            { name: 'id', internalType: 'bytes32', type: 'bytes32' },
        ],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [{ name: 'token', internalType: 'address', type: 'address' }],
        name: 'getTokenByAddress',
        outputs: [{ name: 'tokenId', internalType: 'bytes32', type: 'bytes32' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [{ name: 'tokenId', internalType: 'bytes32', type: 'bytes32' }],
        name: 'getTokenById',
        outputs: [{ name: 'token', internalType: 'address', type: 'address' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [
            { name: 'from', internalType: 'uint256', type: 'uint256' },
            { name: 'to', internalType: 'uint256', type: 'uint256' },
        ],
        name: 'getTokensAt',
        outputs: [{ name: '', internalType: 'address[]', type: 'address[]' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [],
        name: 'getTokensCount',
        outputs: [{ name: '', internalType: 'uint256', type: 'uint256' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [
            { name: 'from', internalType: 'uint256', type: 'uint256' },
            { name: 'to', internalType: 'uint256', type: 'uint256' },
        ],
        name: 'getValidities',
        outputs: [
            { name: 'valid_from', internalType: 'uint256[]', type: 'uint256[]' },
            { name: 'valid_until', internalType: 'uint256[]', type: 'uint256[]' },
            { name: 'metadata', internalType: 'string[]', type: 'string[]' },
            { name: 'tokenAddresses', internalType: 'address[]', type: 'address[]' },
        ],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [
            { name: 'role', internalType: 'bytes32', type: 'bytes32' },
            { name: 'account', internalType: 'address', type: 'address' },
        ],
        name: 'grantRole',
        outputs: [],
        stateMutability: 'nonpayable',
    },
    {
        type: 'function',
        inputs: [
            { name: 'role', internalType: 'bytes32', type: 'bytes32' },
            { name: 'account', internalType: 'address', type: 'address' },
        ],
        name: 'hasRole',
        outputs: [{ name: '', internalType: 'bool', type: 'bool' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [{ name: 'token', internalType: 'address', type: 'address' }],
        name: 'hasToken',
        outputs: [{ name: '', internalType: 'bool', type: 'bool' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [{ name: 'tokenId', internalType: 'bytes32', type: 'bytes32' }],
        name: 'hasTokenId',
        outputs: [{ name: '', internalType: 'bool', type: 'bool' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [{ name: 'account', internalType: 'address', type: 'address' }],
        name: 'isAdmin',
        outputs: [{ name: '', internalType: 'bool', type: 'bool' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [{ name: 'account', internalType: 'address', type: 'address' }],
        name: 'isAdminManager',
        outputs: [{ name: '', internalType: 'bool', type: 'bool' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [
            { name: 'fromRole', internalType: 'bytes32', type: 'bytes32' },
            { name: 'toRole', internalType: 'bytes32', type: 'bytes32' },
        ],
        name: 'isTransferAuthorized',
        outputs: [{ name: '', internalType: 'bool', type: 'bool' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [{ name: 'txid', internalType: 'bytes32', type: 'bytes32' }],
        name: 'knownTransaction',
        outputs: [{ name: '', internalType: 'bool', type: 'bool' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [
            { name: 'tokens', internalType: 'address[]', type: 'address[]' },
            { name: 'accounts', internalType: 'address[]', type: 'address[]' },
            { name: 'values', internalType: 'uint256[]', type: 'uint256[]' },
        ],
        name: 'mint',
        outputs: [],
        stateMutability: 'nonpayable',
    },
    {
        type: 'function',
        inputs: [
            { name: 'tokens', internalType: 'address[]', type: 'address[]' },
            { name: 'accounts', internalType: 'address[]', type: 'address[]' },
            { name: 'tokenIds', internalType: 'uint256[]', type: 'uint256[]' },
        ],
        name: 'mintUniques',
        outputs: [],
        stateMutability: 'nonpayable',
    },
    { type: 'function', inputs: [], name: 'pause', outputs: [], stateMutability: 'nonpayable' },
    {
        type: 'function',
        inputs: [],
        name: 'paused',
        outputs: [{ name: '', internalType: 'bool', type: 'bool' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [
            { name: 'token', internalType: 'address', type: 'address' },
            { name: 'tokenId', internalType: 'bytes32', type: 'bytes32' },
        ],
        name: 'registerToken',
        outputs: [],
        stateMutability: 'nonpayable',
    },
    {
        type: 'function',
        inputs: [],
        name: 'registrar',
        outputs: [{ name: '', internalType: 'contract ISystemRegistrar', type: 'address' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [
            { name: 'role', internalType: 'bytes32', type: 'bytes32' },
            { name: 'account', internalType: 'address', type: 'address' },
        ],
        name: 'renounceRole',
        outputs: [],
        stateMutability: 'nonpayable',
    },
    {
        type: 'function',
        inputs: [
            { name: 'role', internalType: 'bytes32', type: 'bytes32' },
            { name: 'account', internalType: 'address', type: 'address' },
        ],
        name: 'revokeRole',
        outputs: [],
        stateMutability: 'nonpayable',
    },
    {
        type: 'function',
        inputs: [
            { name: 'fromRole', internalType: 'bytes32', type: 'bytes32' },
            { name: 'toRole', internalType: 'bytes32', type: 'bytes32' },
        ],
        name: 'revokeTransfer',
        outputs: [],
        stateMutability: 'nonpayable',
    },
    {
        type: 'function',
        inputs: [
            { name: 'account', internalType: 'address', type: 'address' },
            { name: 'tokenFrom', internalType: 'address', type: 'address' },
            { name: 'tokenTo', internalType: 'address', type: 'address' },
            { name: 'amountFrom', internalType: 'uint256', type: 'uint256' },
            { name: 'amountTo', internalType: 'uint256', type: 'uint256' },
        ],
        name: 'swap',
        outputs: [],
        stateMutability: 'nonpayable',
    },
    {
        type: 'function',
        inputs: [
            { name: 'txid', internalType: 'bytes32', type: 'bytes32' },
            { name: 'to', internalType: 'address', type: 'address' },
            { name: 'tokens', internalType: 'address[]', type: 'address[]' },
            { name: 'amounts', internalType: 'uint256[]', type: 'uint256[]' },
        ],
        name: 'transfer',
        outputs: [],
        stateMutability: 'nonpayable',
    },
    { type: 'function', inputs: [], name: 'unpause', outputs: [], stateMutability: 'nonpayable' },
    {
        type: 'function',
        inputs: [{ name: 'account', internalType: 'address', type: 'address' }],
        name: 'userRole',
        outputs: [{ name: '', internalType: 'bytes32', type: 'bytes32' }],
        stateMutability: 'view',
    },
] as const;

//////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////
// OrganizationFactory
//////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////

export const organizationFactoryAbi = [
    {
        type: 'constructor',
        inputs: [{ name: '_sysRegistrar', internalType: 'address', type: 'address' }],
        stateMutability: 'nonpayable',
    },
    {
        type: 'event',
        anonymous: false,
        inputs: [
            { name: 'organization', internalType: 'address', type: 'address', indexed: true },
            { name: 'label', internalType: 'bytes32', type: 'bytes32', indexed: true },
        ],
        name: 'OrganizationCreated',
    },
    {
        type: 'function',
        inputs: [{ name: 'label', internalType: 'bytes32', type: 'bytes32' }],
        name: 'newOrganization',
        outputs: [],
        stateMutability: 'nonpayable',
    },
    {
        type: 'function',
        inputs: [],
        name: 'registrar',
        outputs: [{ name: '', internalType: 'address', type: 'address' }],
        stateMutability: 'view',
    },
] as const;

//////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////
// ProxyWallet
//////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////

export const proxyWalletAbi = [
    {
        type: 'event',
        anonymous: false,
        inputs: [
            { name: 'organization', internalType: 'address', type: 'address', indexed: true },
            { name: 'account', internalType: 'address', type: 'address', indexed: true },
        ],
        name: 'Authorized',
    },
    {
        type: 'event',
        anonymous: false,
        inputs: [
            { name: 'to', internalType: 'address', type: 'address', indexed: true },
            { name: 'data', internalType: 'bytes', type: 'bytes', indexed: false },
        ],
        name: 'Executed',
    },
    {
        type: 'event',
        anonymous: false,
        inputs: [
            { name: 'organization', internalType: 'address', type: 'address', indexed: true },
            { name: 'account', internalType: 'address', type: 'address', indexed: true },
        ],
        name: 'Revoked',
    },
    {
        type: 'function',
        inputs: [
            { name: 'organization', internalType: 'address', type: 'address' },
            { name: 'account', internalType: 'address', type: 'address' },
        ],
        name: 'authorize',
        outputs: [],
        stateMutability: 'nonpayable',
    },
    {
        type: 'function',
        inputs: [
            { name: 'to', internalType: 'address', type: 'address' },
            { name: 'data', internalType: 'bytes', type: 'bytes' },
        ],
        name: 'execute',
        outputs: [{ name: '', internalType: 'bool', type: 'bool' }],
        stateMutability: 'nonpayable',
    },
    {
        type: 'function',
        inputs: [
            { name: 'organization', internalType: 'address', type: 'address' },
            { name: 'account', internalType: 'address', type: 'address' },
        ],
        name: 'isAuthorized',
        outputs: [{ name: '', internalType: 'bool', type: 'bool' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [
            { name: '', internalType: 'address', type: 'address' },
            { name: '', internalType: 'address', type: 'address' },
            { name: '', internalType: 'uint256', type: 'uint256' },
            { name: '', internalType: 'bytes', type: 'bytes' },
        ],
        name: 'onERC721Received',
        outputs: [{ name: '', internalType: 'bytes4', type: 'bytes4' }],
        stateMutability: 'nonpayable',
    },
    {
        type: 'function',
        inputs: [
            { name: 'organization', internalType: 'address', type: 'address' },
            { name: 'account', internalType: 'address', type: 'address' },
        ],
        name: 'revoke',
        outputs: [],
        stateMutability: 'nonpayable',
    },
] as const;

//////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////
// SystemAccessControl
//////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////

export const systemAccessControlAbi = [
    {
        type: 'constructor',
        inputs: [{ name: 'initialAdmin', internalType: 'address', type: 'address' }],
        stateMutability: 'nonpayable',
    },
    {
        type: 'event',
        anonymous: false,
        inputs: [
            { name: 'role', internalType: 'bytes32', type: 'bytes32', indexed: true },
            { name: 'previousAdminRole', internalType: 'bytes32', type: 'bytes32', indexed: true },
            { name: 'newAdminRole', internalType: 'bytes32', type: 'bytes32', indexed: true },
        ],
        name: 'RoleAdminChanged',
    },
    {
        type: 'event',
        anonymous: false,
        inputs: [
            { name: 'role', internalType: 'bytes32', type: 'bytes32', indexed: true },
            { name: 'account', internalType: 'address', type: 'address', indexed: true },
            { name: 'sender', internalType: 'address', type: 'address', indexed: true },
        ],
        name: 'RoleGranted',
    },
    {
        type: 'event',
        anonymous: false,
        inputs: [
            { name: 'role', internalType: 'bytes32', type: 'bytes32', indexed: true },
            { name: 'account', internalType: 'address', type: 'address', indexed: true },
            { name: 'sender', internalType: 'address', type: 'address', indexed: true },
        ],
        name: 'RoleRevoked',
    },
    {
        type: 'function',
        inputs: [],
        name: 'ADMIN_MANAGER_ROLE',
        outputs: [{ name: '', internalType: 'bytes32', type: 'bytes32' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [],
        name: 'DEFAULT_ADMIN_ROLE',
        outputs: [{ name: '', internalType: 'bytes32', type: 'bytes32' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [],
        name: 'USER_ADMIN',
        outputs: [{ name: '', internalType: 'bytes32', type: 'bytes32' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [{ name: 'role', internalType: 'bytes32', type: 'bytes32' }],
        name: 'getRoleAdmin',
        outputs: [{ name: '', internalType: 'bytes32', type: 'bytes32' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [
            { name: 'role', internalType: 'bytes32', type: 'bytes32' },
            { name: 'index', internalType: 'uint256', type: 'uint256' },
        ],
        name: 'getRoleMember',
        outputs: [{ name: '', internalType: 'address', type: 'address' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [{ name: 'role', internalType: 'bytes32', type: 'bytes32' }],
        name: 'getRoleMemberCount',
        outputs: [{ name: '', internalType: 'uint256', type: 'uint256' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [
            { name: 'role', internalType: 'bytes32', type: 'bytes32' },
            { name: 'account', internalType: 'address', type: 'address' },
        ],
        name: 'grantRole',
        outputs: [],
        stateMutability: 'nonpayable',
    },
    {
        type: 'function',
        inputs: [
            { name: 'role', internalType: 'bytes32', type: 'bytes32' },
            { name: 'account', internalType: 'address', type: 'address' },
        ],
        name: 'hasRole',
        outputs: [{ name: '', internalType: 'bool', type: 'bool' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [{ name: 'account', internalType: 'address', type: 'address' }],
        name: 'isAdminManager',
        outputs: [{ name: '', internalType: 'bool', type: 'bool' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [{ name: 'account', internalType: 'address', type: 'address' }],
        name: 'isUserAdmin',
        outputs: [{ name: '', internalType: 'bool', type: 'bool' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [
            { name: 'role', internalType: 'bytes32', type: 'bytes32' },
            { name: 'account', internalType: 'address', type: 'address' },
        ],
        name: 'renounceRole',
        outputs: [],
        stateMutability: 'nonpayable',
    },
    {
        type: 'function',
        inputs: [
            { name: 'role', internalType: 'bytes32', type: 'bytes32' },
            { name: 'account', internalType: 'address', type: 'address' },
        ],
        name: 'revokeRole',
        outputs: [],
        stateMutability: 'nonpayable',
    },
] as const;

//////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////
// SystemRegistrar
//////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////

export const systemRegistrarAbi = [
    { type: 'constructor', inputs: [], stateMutability: 'nonpayable' },
    {
        type: 'event',
        anonymous: false,
        inputs: [
            { name: 'id', internalType: 'bytes32', type: 'bytes32', indexed: true },
            { name: 'org', internalType: 'address', type: 'address', indexed: true },
            { name: 'accountId', internalType: 'address', type: 'address', indexed: true },
        ],
        name: 'IdRegistered',
    },
    {
        type: 'function',
        inputs: [],
        name: 'ACCESS_CONTROL_LABEL',
        outputs: [{ name: '', internalType: 'bytes32', type: 'bytes32' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [],
        name: 'ACCESS_CONTROL_NODE',
        outputs: [{ name: '', internalType: 'bytes32', type: 'bytes32' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [],
        name: 'ADMIN_MANAGER_ROLE',
        outputs: [{ name: '', internalType: 'bytes32', type: 'bytes32' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [],
        name: 'CONTRACTS_LABEL',
        outputs: [{ name: '', internalType: 'bytes32', type: 'bytes32' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [],
        name: 'CONTRACTS_NODE',
        outputs: [{ name: '', internalType: 'bytes32', type: 'bytes32' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [],
        name: 'ORGANIZATION_FACTORY_LABEL',
        outputs: [{ name: '', internalType: 'bytes32', type: 'bytes32' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [],
        name: 'ORGANIZATION_FACTORY_NODE',
        outputs: [{ name: '', internalType: 'bytes32', type: 'bytes32' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [],
        name: 'ORGANIZATION_LABEL',
        outputs: [{ name: '', internalType: 'bytes32', type: 'bytes32' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [],
        name: 'ORGANIZATION_NODE',
        outputs: [{ name: '', internalType: 'bytes32', type: 'bytes32' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [],
        name: 'TOKEN_FACTORY_LABEL',
        outputs: [{ name: '', internalType: 'bytes32', type: 'bytes32' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [],
        name: 'TOKEN_FACTORY_NODE',
        outputs: [{ name: '', internalType: 'bytes32', type: 'bytes32' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [],
        name: 'USER_ADMIN',
        outputs: [{ name: '', internalType: 'bytes32', type: 'bytes32' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [],
        name: 'WALLET_FACTORY_LABEL',
        outputs: [{ name: '', internalType: 'bytes32', type: 'bytes32' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [],
        name: 'WALLET_FACTORY_NODE',
        outputs: [{ name: '', internalType: 'bytes32', type: 'bytes32' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [],
        name: 'accessControl',
        outputs: [{ name: '', internalType: 'contract SystemAccessControl', type: 'address' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [
            { name: '', internalType: 'bytes32', type: 'bytes32' },
            { name: '', internalType: 'address', type: 'address' },
        ],
        name: 'accountIds',
        outputs: [{ name: '', internalType: 'address', type: 'address' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [{ name: 'node', internalType: 'bytes32', type: 'bytes32' }],
        name: 'addr',
        outputs: [{ name: '', internalType: 'address', type: 'address' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [{ name: '', internalType: 'uint256', type: 'uint256' }],
        name: 'allIds',
        outputs: [{ name: '', internalType: 'bytes32', type: 'bytes32' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [],
        name: 'ens',
        outputs: [{ name: '', internalType: 'contract ENS', type: 'address' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [
            { name: 'from', internalType: 'uint256', type: 'uint256' },
            { name: 'to', internalType: 'uint256', type: 'uint256' },
        ],
        name: 'getAllIds',
        outputs: [{ name: '', internalType: 'bytes32[]', type: 'bytes32[]' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [
            { name: 'fromId', internalType: 'uint256', type: 'uint256' },
            { name: 'toId', internalType: 'uint256', type: 'uint256' },
            { name: 'orgs', internalType: 'address[]', type: 'address[]' },
        ],
        name: 'getAllIdsForOrg',
        outputs: [
            { name: '', internalType: 'bytes32[]', type: 'bytes32[]' },
            { name: '', internalType: 'address[][]', type: 'address[][]' },
            { name: '', internalType: 'address[][]', type: 'address[][]' },
        ],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [],
        name: 'getAllOrgs',
        outputs: [{ name: '', internalType: 'address[]', type: 'address[]' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [
            { name: 'orgs', internalType: 'address[]', type: 'address[]' },
            { name: 'id', internalType: 'bytes32', type: 'bytes32' },
        ],
        name: 'getIdForEveryOrg',
        outputs: [
            { name: '', internalType: 'address[]', type: 'address[]' },
            { name: '', internalType: 'address[]', type: 'address[]' },
        ],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [{ name: 'index', internalType: 'uint256', type: 'uint256' }],
        name: 'getOrganizationAt',
        outputs: [{ name: '', internalType: 'address', type: 'address' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [],
        name: 'getOrganizationLength',
        outputs: [{ name: '', internalType: 'uint256', type: 'uint256' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [],
        name: 'idCount',
        outputs: [{ name: '', internalType: 'uint256', type: 'uint256' }],
        stateMutability: 'view',
    },
    { type: 'function', inputs: [], name: 'initialize', outputs: [], stateMutability: 'nonpayable' },
    {
        type: 'function',
        inputs: [],
        name: 'organizationFactory',
        outputs: [{ name: '', internalType: 'contract IOrganizationFactory', type: 'address' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [
            { name: 'label', internalType: 'bytes32', type: 'bytes32' },
            { name: 'contractAddress', internalType: 'address', type: 'address' },
        ],
        name: 'registerContract',
        outputs: [],
        stateMutability: 'nonpayable',
    },
    {
        type: 'function',
        inputs: [
            { name: 'id', internalType: 'bytes32', type: 'bytes32' },
            { name: 'org', internalType: 'address', type: 'address' },
            { name: 'account', internalType: 'address', type: 'address' },
            { name: 'orgs', internalType: 'address[]', type: 'address[]' },
        ],
        name: 'registerId',
        outputs: [],
        stateMutability: 'nonpayable',
    },
    {
        type: 'function',
        inputs: [
            { name: 'label', internalType: 'bytes32', type: 'bytes32' },
            { name: 'organization', internalType: 'address', type: 'address' },
        ],
        name: 'registerOrganization',
        outputs: [],
        stateMutability: 'nonpayable',
    },
    {
        type: 'function',
        inputs: [
            { name: 'label', internalType: 'bytes32', type: 'bytes32' },
            { name: 'node', internalType: 'bytes32', type: 'bytes32' },
        ],
        name: 'registerRecord',
        outputs: [],
        stateMutability: 'nonpayable',
    },
    {
        type: 'function',
        inputs: [{ name: 'node', internalType: 'bytes32', type: 'bytes32' }],
        name: 'resolver',
        outputs: [{ name: '', internalType: 'address', type: 'address' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [
            { name: 'operator', internalType: 'address', type: 'address' },
            { name: 'approved', internalType: 'bool', type: 'bool' },
        ],
        name: 'setApprovalForAll',
        outputs: [],
        stateMutability: 'nonpayable',
    },
    {
        type: 'function',
        inputs: [],
        name: 'tokenFactory',
        outputs: [{ name: '', internalType: 'contract ITokenFactory', type: 'address' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        inputs: [],
        name: 'walletFactory',
        outputs: [{ name: '', internalType: 'contract IWalletFactory', type: 'address' }],
        stateMutability: 'view',
    },
] as const;

//////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////
// TokenFactory
//////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////

export const tokenFactoryAbi = [
    {
        type: 'event',
        anonymous: false,
        inputs: [
            { name: 'organization', internalType: 'address', type: 'address', indexed: true },
            { name: 'token', internalType: 'address', type: 'address', indexed: true },
            { name: 'symbol', internalType: 'string', type: 'string', indexed: false },
            { name: 'validFrom', internalType: 'uint256', type: 'uint256', indexed: false },
            { name: 'validUntil', internalType: 'uint256', type: 'uint256', indexed: false },
        ],
        name: 'ExpiringTokenCreated',
    },
    {
        type: 'event',
        anonymous: false,
        inputs: [
            { name: 'organization', internalType: 'address', type: 'address', indexed: true },
            { name: 'token', internalType: 'address', type: 'address', indexed: true },
            { name: 'symbol', internalType: 'string', type: 'string', indexed: false },
        ],
        name: 'PerpetualTokenCreated',
    },
    {
        type: 'event',
        anonymous: false,
        inputs: [
            { name: 'organization', internalType: 'address', type: 'address', indexed: true },
            { name: 'token', internalType: 'address', type: 'address', indexed: true },
            { name: 'symbol', internalType: 'string', type: 'string', indexed: false },
            { name: 'isTransferable', internalType: 'bool', type: 'bool', indexed: false },
        ],
        name: 'UniqueTokenCreated',
    },
    {
        type: 'function',
        inputs: [
            { name: 'tokenId', internalType: 'bytes32', type: 'bytes32' },
            { name: 'name', internalType: 'string', type: 'string' },
            { name: 'symbol', internalType: 'string', type: 'string' },
            { name: 'decimals', internalType: 'uint8', type: 'uint8' },
            { name: 'organization', internalType: 'address', type: 'address' },
            { name: 'validFrom', internalType: 'uint256', type: 'uint256' },
            { name: 'validUntil', internalType: 'uint256', type: 'uint256' },
        ],
        name: 'newExpiringToken',
        outputs: [],
        stateMutability: 'nonpayable',
    },
    {
        type: 'function',
        inputs: [
            { name: 'tokenId', internalType: 'bytes32', type: 'bytes32' },
            { name: 'name', internalType: 'string', type: 'string' },
            { name: 'symbol', internalType: 'string', type: 'string' },
            { name: 'decimals', internalType: 'uint8', type: 'uint8' },
            { name: 'organization', internalType: 'address', type: 'address' },
        ],
        name: 'newPerpetualToken',
        outputs: [],
        stateMutability: 'nonpayable',
    },
    {
        type: 'function',
        inputs: [
            { name: 'tokenId', internalType: 'bytes32', type: 'bytes32' },
            { name: 'name', internalType: 'string', type: 'string' },
            { name: 'symbol', internalType: 'string', type: 'string' },
            { name: 'organization', internalType: 'address', type: 'address' },
            { name: 'isTransferable', internalType: 'bool', type: 'bool' },
        ],
        name: 'newUniqueToken',
        outputs: [],
        stateMutability: 'nonpayable',
    },
] as const;

//////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////
// WalletFactory
//////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////

export const walletFactoryAbi = [
    {
        type: 'constructor',
        inputs: [{ name: '_sysRegistrar', internalType: 'address', type: 'address' }],
        stateMutability: 'nonpayable',
    },
    {
        type: 'event',
        anonymous: false,
        inputs: [
            { name: 'wallet', internalType: 'address', type: 'address', indexed: true },
            { name: 'role', internalType: 'bytes32', type: 'bytes32', indexed: true },
        ],
        name: 'ProxyWalletCreated',
    },
    {
        type: 'function',
        inputs: [{ name: 'role', internalType: 'bytes32', type: 'bytes32' }],
        name: 'newWallet',
        outputs: [],
        stateMutability: 'nonpayable',
    },
    {
        type: 'function',
        inputs: [],
        name: 'registrar',
        outputs: [{ name: '', internalType: 'address', type: 'address' }],
        stateMutability: 'view',
    },
] as const;
