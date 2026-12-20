// Auto-generated from contracts/out/ (Foundry solc 0.8.24)
export const COFFER_VAULT_ABI = [
  {
    "type": "constructor",
    "inputs": [
      {
        "name": "cusdc",
        "type": "address",
        "internalType": "address"
      }
    ],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "CUSDC",
    "inputs": [],
    "outputs": [
      {
        "name": "",
        "type": "address",
        "internalType": "contract IERC7984"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "agentSpend",
    "inputs": [
      {
        "name": "vaultId",
        "type": "uint64",
        "internalType": "uint64"
      },
      {
        "name": "recipient",
        "type": "address",
        "internalType": "address"
      },
      {
        "name": "encAmount",
        "type": "bytes32",
        "internalType": "externalEuint64"
      },
      {
        "name": "inputProof",
        "type": "bytes",
        "internalType": "bytes"
      },
      {
        "name": "memoHash",
        "type": "bytes32",
        "internalType": "bytes32"
      }
    ],
    "outputs": [
      {
        "name": "receiptId",
        "type": "uint64",
        "internalType": "uint64"
      }
    ],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "confidentialProtocolId",
    "inputs": [],
    "outputs": [
      {
        "name": "",
        "type": "uint256",
        "internalType": "uint256"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "createVault",
    "inputs": [
      {
        "name": "label",
        "type": "string",
        "internalType": "string"
      }
    ],
    "outputs": [
      {
        "name": "vaultId",
        "type": "uint64",
        "internalType": "uint64"
      }
    ],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "createVaultWithOperator",
    "inputs": [
      {
        "name": "label",
        "type": "string",
        "internalType": "string"
      },
      {
        "name": "operator",
        "type": "address",
        "internalType": "address"
      }
    ],
    "outputs": [
      {
        "name": "vaultId",
        "type": "uint64",
        "internalType": "uint64"
      }
    ],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "deposit",
    "inputs": [
      {
        "name": "vaultId",
        "type": "uint64",
        "internalType": "uint64"
      },
      {
        "name": "encAmount",
        "type": "bytes32",
        "internalType": "externalEuint64"
      },
      {
        "name": "inputProof",
        "type": "bytes",
        "internalType": "bytes"
      }
    ],
    "outputs": [],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "executePolicySpendFromOperator",
    "inputs": [
      {
        "name": "vaultId",
        "type": "uint64",
        "internalType": "uint64"
      },
      {
        "name": "agent",
        "type": "address",
        "internalType": "address"
      },
      {
        "name": "recipient",
        "type": "address",
        "internalType": "address"
      },
      {
        "name": "encAmount",
        "type": "bytes32",
        "internalType": "euint64"
      },
      {
        "name": "memoHash",
        "type": "bytes32",
        "internalType": "bytes32"
      }
    ],
    "outputs": [
      {
        "name": "executed",
        "type": "bytes32",
        "internalType": "euint64"
      },
      {
        "name": "approved",
        "type": "bytes32",
        "internalType": "ebool"
      },
      {
        "name": "receiptId",
        "type": "uint64",
        "internalType": "uint64"
      }
    ],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "finalizeSolvencyProof",
    "inputs": [
      {
        "name": "vaultId",
        "type": "uint64",
        "internalType": "uint64"
      },
      {
        "name": "clearSolvent",
        "type": "bool",
        "internalType": "bool"
      },
      {
        "name": "decryptionProof",
        "type": "bytes",
        "internalType": "bytes"
      }
    ],
    "outputs": [],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "getAgentPolicy",
    "inputs": [
      {
        "name": "vaultId",
        "type": "uint64",
        "internalType": "uint64"
      },
      {
        "name": "agent",
        "type": "address",
        "internalType": "address"
      }
    ],
    "outputs": [
      {
        "name": "",
        "type": "tuple",
        "internalType": "struct CofferVault.AgentPolicy",
        "components": [
          {
            "name": "enabled",
            "type": "bool",
            "internalType": "bool"
          },
          {
            "name": "revealStatusToAgent",
            "type": "bool",
            "internalType": "bool"
          },
          {
            "name": "epochDuration",
            "type": "uint64",
            "internalType": "uint64"
          },
          {
            "name": "currentEpochId",
            "type": "uint64",
            "internalType": "uint64"
          },
          {
            "name": "encPerTxLimit",
            "type": "bytes32",
            "internalType": "euint64"
          },
          {
            "name": "encEpochLimit",
            "type": "bytes32",
            "internalType": "euint64"
          },
          {
            "name": "encTotalAllowance",
            "type": "bytes32",
            "internalType": "euint64"
          },
          {
            "name": "encMinTreasuryFloor",
            "type": "bytes32",
            "internalType": "euint64"
          },
          {
            "name": "encSpentInEpoch",
            "type": "bytes32",
            "internalType": "euint64"
          },
          {
            "name": "encSpentTotal",
            "type": "bytes32",
            "internalType": "euint64"
          }
        ]
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "getOwnerVaultIds",
    "inputs": [
      {
        "name": "owner",
        "type": "address",
        "internalType": "address"
      }
    ],
    "outputs": [
      {
        "name": "",
        "type": "uint64[]",
        "internalType": "uint64[]"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "getReceipt",
    "inputs": [
      {
        "name": "receiptId",
        "type": "uint64",
        "internalType": "uint64"
      }
    ],
    "outputs": [
      {
        "name": "",
        "type": "tuple",
        "internalType": "struct CofferVault.SpendReceipt",
        "components": [
          {
            "name": "receiptId",
            "type": "uint64",
            "internalType": "uint64"
          },
          {
            "name": "vaultId",
            "type": "uint64",
            "internalType": "uint64"
          },
          {
            "name": "agent",
            "type": "address",
            "internalType": "address"
          },
          {
            "name": "recipient",
            "type": "address",
            "internalType": "address"
          },
          {
            "name": "timestamp",
            "type": "uint64",
            "internalType": "uint64"
          },
          {
            "name": "memoHash",
            "type": "bytes32",
            "internalType": "bytes32"
          },
          {
            "name": "encRequested",
            "type": "bytes32",
            "internalType": "euint64"
          },
          {
            "name": "encExecuted",
            "type": "bytes32",
            "internalType": "euint64"
          },
          {
            "name": "encApproved",
            "type": "bytes32",
            "internalType": "ebool"
          }
        ]
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "getVault",
    "inputs": [
      {
        "name": "vaultId",
        "type": "uint64",
        "internalType": "uint64"
      }
    ],
    "outputs": [
      {
        "name": "",
        "type": "tuple",
        "internalType": "struct CofferVault.Vault",
        "components": [
          {
            "name": "owner",
            "type": "address",
            "internalType": "address"
          },
          {
            "name": "active",
            "type": "bool",
            "internalType": "bool"
          },
          {
            "name": "receiptCount",
            "type": "uint32",
            "internalType": "uint32"
          },
          {
            "name": "createdAt",
            "type": "uint64",
            "internalType": "uint64"
          },
          {
            "name": "label",
            "type": "string",
            "internalType": "string"
          },
          {
            "name": "encBalance",
            "type": "bytes32",
            "internalType": "euint64"
          },
          {
            "name": "encTotalSpent",
            "type": "bytes32",
            "internalType": "euint64"
          },
          {
            "name": "solvencyPending",
            "type": "bool",
            "internalType": "bool"
          },
          {
            "name": "pendingThreshold",
            "type": "uint64",
            "internalType": "uint64"
          },
          {
            "name": "pendingSolventHandle",
            "type": "bytes32",
            "internalType": "ebool"
          },
          {
            "name": "certifiedThreshold",
            "type": "uint64",
            "internalType": "uint64"
          },
          {
            "name": "certifiedSolvent",
            "type": "bool",
            "internalType": "bool"
          },
          {
            "name": "certifiedAt",
            "type": "uint64",
            "internalType": "uint64"
          }
        ]
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "getVaultAgents",
    "inputs": [
      {
        "name": "vaultId",
        "type": "uint64",
        "internalType": "uint64"
      }
    ],
    "outputs": [
      {
        "name": "",
        "type": "address[]",
        "internalType": "address[]"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "getVaultOwnerAndReveal",
    "inputs": [
      {
        "name": "vaultId",
        "type": "uint64",
        "internalType": "uint64"
      },
      {
        "name": "agent",
        "type": "address",
        "internalType": "address"
      }
    ],
    "outputs": [
      {
        "name": "owner",
        "type": "address",
        "internalType": "address"
      },
      {
        "name": "revealToAgent",
        "type": "bool",
        "internalType": "bool"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "getVaultReceiptIds",
    "inputs": [
      {
        "name": "vaultId",
        "type": "uint64",
        "internalType": "uint64"
      }
    ],
    "outputs": [
      {
        "name": "",
        "type": "uint64[]",
        "internalType": "uint64[]"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "grantBalanceAuditor",
    "inputs": [
      {
        "name": "vaultId",
        "type": "uint64",
        "internalType": "uint64"
      },
      {
        "name": "auditor",
        "type": "address",
        "internalType": "address"
      }
    ],
    "outputs": [],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "grantPolicyAuditor",
    "inputs": [
      {
        "name": "vaultId",
        "type": "uint64",
        "internalType": "uint64"
      },
      {
        "name": "agent",
        "type": "address",
        "internalType": "address"
      },
      {
        "name": "auditor",
        "type": "address",
        "internalType": "address"
      }
    ],
    "outputs": [],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "grantReceiptAuditor",
    "inputs": [
      {
        "name": "receiptId",
        "type": "uint64",
        "internalType": "uint64"
      },
      {
        "name": "auditor",
        "type": "address",
        "internalType": "address"
      }
    ],
    "outputs": [],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "receiptCount",
    "inputs": [],
    "outputs": [
      {
        "name": "",
        "type": "uint64",
        "internalType": "uint64"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "requestSolvencyProof",
    "inputs": [
      {
        "name": "vaultId",
        "type": "uint64",
        "internalType": "uint64"
      },
      {
        "name": "thresholdAtomic",
        "type": "uint64",
        "internalType": "uint64"
      }
    ],
    "outputs": [
      {
        "name": "solventHandle",
        "type": "bytes32",
        "internalType": "ebool"
      }
    ],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "resetAgentSpend",
    "inputs": [
      {
        "name": "vaultId",
        "type": "uint64",
        "internalType": "uint64"
      },
      {
        "name": "agent",
        "type": "address",
        "internalType": "address"
      }
    ],
    "outputs": [],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "revokeAgent",
    "inputs": [
      {
        "name": "vaultId",
        "type": "uint64",
        "internalType": "uint64"
      },
      {
        "name": "agent",
        "type": "address",
        "internalType": "address"
      }
    ],
    "outputs": [],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "rfqOperators",
    "inputs": [
      {
        "name": "vaultId",
        "type": "uint64",
        "internalType": "uint64"
      },
      {
        "name": "operator",
        "type": "address",
        "internalType": "address"
      }
    ],
    "outputs": [
      {
        "name": "",
        "type": "bool",
        "internalType": "bool"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "setAgentPolicy",
    "inputs": [
      {
        "name": "vaultId",
        "type": "uint64",
        "internalType": "uint64"
      },
      {
        "name": "agent",
        "type": "address",
        "internalType": "address"
      },
      {
        "name": "epochDuration",
        "type": "uint64",
        "internalType": "uint64"
      },
      {
        "name": "revealStatusToAgent",
        "type": "bool",
        "internalType": "bool"
      },
      {
        "name": "perTx",
        "type": "bytes32",
        "internalType": "externalEuint64"
      },
      {
        "name": "epochLim",
        "type": "bytes32",
        "internalType": "externalEuint64"
      },
      {
        "name": "totalLim",
        "type": "bytes32",
        "internalType": "externalEuint64"
      },
      {
        "name": "floorLim",
        "type": "bytes32",
        "internalType": "externalEuint64"
      },
      {
        "name": "inputProof",
        "type": "bytes",
        "internalType": "bytes"
      }
    ],
    "outputs": [],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "setRfqOperator",
    "inputs": [
      {
        "name": "vaultId",
        "type": "uint64",
        "internalType": "uint64"
      },
      {
        "name": "operator",
        "type": "address",
        "internalType": "address"
      },
      {
        "name": "approved",
        "type": "bool",
        "internalType": "bool"
      }
    ],
    "outputs": [],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "vaultCount",
    "inputs": [],
    "outputs": [
      {
        "name": "",
        "type": "uint64",
        "internalType": "uint64"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "withdraw",
    "inputs": [
      {
        "name": "vaultId",
        "type": "uint64",
        "internalType": "uint64"
      },
      {
        "name": "encAmount",
        "type": "bytes32",
        "internalType": "externalEuint64"
      },
      {
        "name": "inputProof",
        "type": "bytes",
        "internalType": "bytes"
      }
    ],
    "outputs": [],
    "stateMutability": "nonpayable"
  },
  {
    "type": "event",
    "name": "AgentPolicySet",
    "inputs": [
      {
        "name": "vaultId",
        "type": "uint64",
        "indexed": true,
        "internalType": "uint64"
      },
      {
        "name": "agent",
        "type": "address",
        "indexed": true,
        "internalType": "address"
      },
      {
        "name": "epochDuration",
        "type": "uint64",
        "indexed": false,
        "internalType": "uint64"
      },
      {
        "name": "revealStatusToAgent",
        "type": "bool",
        "indexed": false,
        "internalType": "bool"
      }
    ],
    "anonymous": false
  },
  {
    "type": "event",
    "name": "AgentRevoked",
    "inputs": [
      {
        "name": "vaultId",
        "type": "uint64",
        "indexed": true,
        "internalType": "uint64"
      },
      {
        "name": "agent",
        "type": "address",
        "indexed": true,
        "internalType": "address"
      }
    ],
    "anonymous": false
  },
  {
    "type": "event",
    "name": "AgentSpendExecuted",
    "inputs": [
      {
        "name": "receiptId",
        "type": "uint64",
        "indexed": true,
        "internalType": "uint64"
      },
      {
        "name": "vaultId",
        "type": "uint64",
        "indexed": true,
        "internalType": "uint64"
      },
      {
        "name": "agent",
        "type": "address",
        "indexed": true,
        "internalType": "address"
      },
      {
        "name": "recipient",
        "type": "address",
        "indexed": false,
        "internalType": "address"
      },
      {
        "name": "memoHash",
        "type": "bytes32",
        "indexed": false,
        "internalType": "bytes32"
      },
      {
        "name": "viaOperator",
        "type": "bool",
        "indexed": false,
        "internalType": "bool"
      }
    ],
    "anonymous": false
  },
  {
    "type": "event",
    "name": "AgentSpendReset",
    "inputs": [
      {
        "name": "vaultId",
        "type": "uint64",
        "indexed": true,
        "internalType": "uint64"
      },
      {
        "name": "agent",
        "type": "address",
        "indexed": true,
        "internalType": "address"
      }
    ],
    "anonymous": false
  },
  {
    "type": "event",
    "name": "BalanceAuditorGranted",
    "inputs": [
      {
        "name": "vaultId",
        "type": "uint64",
        "indexed": true,
        "internalType": "uint64"
      },
      {
        "name": "auditor",
        "type": "address",
        "indexed": true,
        "internalType": "address"
      },
      {
        "name": "balanceHandle",
        "type": "bytes32",
        "indexed": false,
        "internalType": "bytes32"
      },
      {
        "name": "totalSpentHandle",
        "type": "bytes32",
        "indexed": false,
        "internalType": "bytes32"
      }
    ],
    "anonymous": false
  },
  {
    "type": "event",
    "name": "Deposited",
    "inputs": [
      {
        "name": "vaultId",
        "type": "uint64",
        "indexed": true,
        "internalType": "uint64"
      },
      {
        "name": "depositor",
        "type": "address",
        "indexed": true,
        "internalType": "address"
      },
      {
        "name": "encReceivedHandle",
        "type": "bytes32",
        "indexed": false,
        "internalType": "bytes32"
      }
    ],
    "anonymous": false
  },
  {
    "type": "event",
    "name": "PolicyAuditorGranted",
    "inputs": [
      {
        "name": "vaultId",
        "type": "uint64",
        "indexed": true,
        "internalType": "uint64"
      },
      {
        "name": "agent",
        "type": "address",
        "indexed": true,
        "internalType": "address"
      },
      {
        "name": "auditor",
        "type": "address",
        "indexed": true,
        "internalType": "address"
      }
    ],
    "anonymous": false
  },
  {
    "type": "event",
    "name": "PublicDecryptionVerified",
    "inputs": [
      {
        "name": "handlesList",
        "type": "bytes32[]",
        "indexed": false,
        "internalType": "bytes32[]"
      },
      {
        "name": "abiEncodedCleartexts",
        "type": "bytes",
        "indexed": false,
        "internalType": "bytes"
      }
    ],
    "anonymous": false
  },
  {
    "type": "event",
    "name": "ReceiptAuditorGranted",
    "inputs": [
      {
        "name": "vaultId",
        "type": "uint64",
        "indexed": true,
        "internalType": "uint64"
      },
      {
        "name": "receiptId",
        "type": "uint64",
        "indexed": true,
        "internalType": "uint64"
      },
      {
        "name": "auditor",
        "type": "address",
        "indexed": true,
        "internalType": "address"
      }
    ],
    "anonymous": false
  },
  {
    "type": "event",
    "name": "RfqOperatorSet",
    "inputs": [
      {
        "name": "vaultId",
        "type": "uint64",
        "indexed": true,
        "internalType": "uint64"
      },
      {
        "name": "operator",
        "type": "address",
        "indexed": true,
        "internalType": "address"
      },
      {
        "name": "approved",
        "type": "bool",
        "indexed": false,
        "internalType": "bool"
      }
    ],
    "anonymous": false
  },
  {
    "type": "event",
    "name": "SolvencyProofFinalized",
    "inputs": [
      {
        "name": "vaultId",
        "type": "uint64",
        "indexed": true,
        "internalType": "uint64"
      },
      {
        "name": "certifiedThreshold",
        "type": "uint64",
        "indexed": false,
        "internalType": "uint64"
      },
      {
        "name": "certifiedSolvent",
        "type": "bool",
        "indexed": false,
        "internalType": "bool"
      },
      {
        "name": "certifiedAt",
        "type": "uint64",
        "indexed": false,
        "internalType": "uint64"
      }
    ],
    "anonymous": false
  },
  {
    "type": "event",
    "name": "SolvencyProofRequested",
    "inputs": [
      {
        "name": "vaultId",
        "type": "uint64",
        "indexed": true,
        "internalType": "uint64"
      },
      {
        "name": "thresholdAtomic",
        "type": "uint64",
        "indexed": false,
        "internalType": "uint64"
      },
      {
        "name": "solventHandle",
        "type": "bytes32",
        "indexed": false,
        "internalType": "bytes32"
      },
      {
        "name": "requester",
        "type": "address",
        "indexed": true,
        "internalType": "address"
      }
    ],
    "anonymous": false
  },
  {
    "type": "event",
    "name": "VaultCreated",
    "inputs": [
      {
        "name": "vaultId",
        "type": "uint64",
        "indexed": true,
        "internalType": "uint64"
      },
      {
        "name": "owner",
        "type": "address",
        "indexed": true,
        "internalType": "address"
      },
      {
        "name": "label",
        "type": "string",
        "indexed": false,
        "internalType": "string"
      }
    ],
    "anonymous": false
  },
  {
    "type": "event",
    "name": "Withdrawn",
    "inputs": [
      {
        "name": "vaultId",
        "type": "uint64",
        "indexed": true,
        "internalType": "uint64"
      },
      {
        "name": "owner",
        "type": "address",
        "indexed": true,
        "internalType": "address"
      },
      {
        "name": "encActualHandle",
        "type": "bytes32",
        "indexed": false,
        "internalType": "bytes32"
      }
    ],
    "anonymous": false
  },
  {
    "type": "error",
    "name": "AgentNotEnabled",
    "inputs": []
  },
  {
    "type": "error",
    "name": "InvalidAgent",
    "inputs": []
  },
  {
    "type": "error",
    "name": "InvalidEpochDuration",
    "inputs": []
  },
  {
    "type": "error",
    "name": "InvalidKMSSignatures",
    "inputs": []
  },
  {
    "type": "error",
    "name": "InvalidReceipt",
    "inputs": []
  },
  {
    "type": "error",
    "name": "InvalidRecipient",
    "inputs": []
  },
  {
    "type": "error",
    "name": "InvalidVault",
    "inputs": []
  },
  {
    "type": "error",
    "name": "NoPendingSolvencyProof",
    "inputs": []
  },
  {
    "type": "error",
    "name": "NotVaultOwner",
    "inputs": []
  },
  {
    "type": "error",
    "name": "PolicyNotInitialized",
    "inputs": []
  },
  {
    "type": "error",
    "name": "ReentrancyGuardReentrantCall",
    "inputs": []
  },
  {
    "type": "error",
    "name": "SenderNotAllowedToUseHandle",
    "inputs": [
      {
        "name": "handle",
        "type": "bytes32",
        "internalType": "bytes32"
      },
      {
        "name": "sender",
        "type": "address",
        "internalType": "address"
      }
    ]
  },
  {
    "type": "error",
    "name": "UnauthorizedCiphertext",
    "inputs": []
  },
  {
    "type": "error",
    "name": "UnauthorizedOperator",
    "inputs": []
  },
  {
    "type": "error",
    "name": "UnauthorizedSolvencyRequester",
    "inputs": []
  },
  {
    "type": "error",
    "name": "ZamaProtocolUnsupported",
    "inputs": []
  },
  {
    "type": "error",
    "name": "ZeroAddress",
    "inputs": []
  }
] as const;

export const COFFER_RFQ_ABI = [
  {
    "type": "constructor",
    "inputs": [
      {
        "name": "vault",
        "type": "address",
        "internalType": "address"
      }
    ],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "MAX_TTL",
    "inputs": [],
    "outputs": [
      {
        "name": "",
        "type": "uint64",
        "internalType": "uint64"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "VAULT",
    "inputs": [],
    "outputs": [
      {
        "name": "",
        "type": "address",
        "internalType": "contract ICofferVault"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "cancelQuote",
    "inputs": [
      {
        "name": "quoteId",
        "type": "uint64",
        "internalType": "uint64"
      }
    ],
    "outputs": [],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "confidentialProtocolId",
    "inputs": [],
    "outputs": [
      {
        "name": "",
        "type": "uint256",
        "internalType": "uint256"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "createQuote",
    "inputs": [
      {
        "name": "vaultId",
        "type": "uint64",
        "internalType": "uint64"
      },
      {
        "name": "ttlSeconds",
        "type": "uint64",
        "internalType": "uint64"
      },
      {
        "name": "title",
        "type": "string",
        "internalType": "string"
      },
      {
        "name": "summary",
        "type": "string",
        "internalType": "string"
      },
      {
        "name": "specHash",
        "type": "bytes32",
        "internalType": "bytes32"
      },
      {
        "name": "encAskPrice",
        "type": "bytes32",
        "internalType": "externalEuint64"
      },
      {
        "name": "inputProof",
        "type": "bytes",
        "internalType": "bytes"
      }
    ],
    "outputs": [
      {
        "name": "quoteId",
        "type": "uint64",
        "internalType": "uint64"
      }
    ],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "fillQuote",
    "inputs": [
      {
        "name": "quoteId",
        "type": "uint64",
        "internalType": "uint64"
      },
      {
        "name": "vaultId",
        "type": "uint64",
        "internalType": "uint64"
      },
      {
        "name": "encMaxBid",
        "type": "bytes32",
        "internalType": "externalEuint64"
      },
      {
        "name": "inputProof",
        "type": "bytes",
        "internalType": "bytes"
      }
    ],
    "outputs": [
      {
        "name": "receiptId",
        "type": "uint64",
        "internalType": "uint64"
      }
    ],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "getQuote",
    "inputs": [
      {
        "name": "quoteId",
        "type": "uint64",
        "internalType": "uint64"
      }
    ],
    "outputs": [
      {
        "name": "",
        "type": "tuple",
        "internalType": "struct CofferRFQ.SealedQuote",
        "components": [
          {
            "name": "quoteId",
            "type": "uint64",
            "internalType": "uint64"
          },
          {
            "name": "vaultId",
            "type": "uint64",
            "internalType": "uint64"
          },
          {
            "name": "filledVaultId",
            "type": "uint64",
            "internalType": "uint64"
          },
          {
            "name": "receiptId",
            "type": "uint64",
            "internalType": "uint64"
          },
          {
            "name": "vendor",
            "type": "address",
            "internalType": "address"
          },
          {
            "name": "filledBy",
            "type": "address",
            "internalType": "address"
          },
          {
            "name": "createdAt",
            "type": "uint64",
            "internalType": "uint64"
          },
          {
            "name": "expiresAt",
            "type": "uint64",
            "internalType": "uint64"
          },
          {
            "name": "settledAt",
            "type": "uint64",
            "internalType": "uint64"
          },
          {
            "name": "settled",
            "type": "bool",
            "internalType": "bool"
          },
          {
            "name": "cancelled",
            "type": "bool",
            "internalType": "bool"
          },
          {
            "name": "title",
            "type": "string",
            "internalType": "string"
          },
          {
            "name": "summary",
            "type": "string",
            "internalType": "string"
          },
          {
            "name": "specHash",
            "type": "bytes32",
            "internalType": "bytes32"
          },
          {
            "name": "encAskPrice",
            "type": "bytes32",
            "internalType": "euint64"
          },
          {
            "name": "encMaxBid",
            "type": "bytes32",
            "internalType": "euint64"
          },
          {
            "name": "encClearedPrice",
            "type": "bytes32",
            "internalType": "euint64"
          },
          {
            "name": "encCleared",
            "type": "bytes32",
            "internalType": "ebool"
          }
        ]
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "getVendorQuoteIds",
    "inputs": [
      {
        "name": "vendor",
        "type": "address",
        "internalType": "address"
      }
    ],
    "outputs": [
      {
        "name": "",
        "type": "uint64[]",
        "internalType": "uint64[]"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "grantClearedQuoteAuditor",
    "inputs": [
      {
        "name": "quoteId",
        "type": "uint64",
        "internalType": "uint64"
      },
      {
        "name": "auditor",
        "type": "address",
        "internalType": "address"
      }
    ],
    "outputs": [],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "quoteCount",
    "inputs": [],
    "outputs": [
      {
        "name": "",
        "type": "uint64",
        "internalType": "uint64"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "event",
    "name": "QuoteAuditorGranted",
    "inputs": [
      {
        "name": "quoteId",
        "type": "uint64",
        "indexed": true,
        "internalType": "uint64"
      },
      {
        "name": "auditor",
        "type": "address",
        "indexed": true,
        "internalType": "address"
      },
      {
        "name": "grantedBy",
        "type": "address",
        "indexed": true,
        "internalType": "address"
      }
    ],
    "anonymous": false
  },
  {
    "type": "event",
    "name": "QuoteCancelled",
    "inputs": [
      {
        "name": "quoteId",
        "type": "uint64",
        "indexed": true,
        "internalType": "uint64"
      },
      {
        "name": "vendor",
        "type": "address",
        "indexed": true,
        "internalType": "address"
      }
    ],
    "anonymous": false
  },
  {
    "type": "event",
    "name": "QuoteCreated",
    "inputs": [
      {
        "name": "quoteId",
        "type": "uint64",
        "indexed": true,
        "internalType": "uint64"
      },
      {
        "name": "vaultId",
        "type": "uint64",
        "indexed": true,
        "internalType": "uint64"
      },
      {
        "name": "vendor",
        "type": "address",
        "indexed": true,
        "internalType": "address"
      },
      {
        "name": "expiresAt",
        "type": "uint64",
        "indexed": false,
        "internalType": "uint64"
      },
      {
        "name": "title",
        "type": "string",
        "indexed": false,
        "internalType": "string"
      },
      {
        "name": "specHash",
        "type": "bytes32",
        "indexed": false,
        "internalType": "bytes32"
      }
    ],
    "anonymous": false
  },
  {
    "type": "event",
    "name": "QuoteSettled",
    "inputs": [
      {
        "name": "quoteId",
        "type": "uint64",
        "indexed": true,
        "internalType": "uint64"
      },
      {
        "name": "vaultId",
        "type": "uint64",
        "indexed": true,
        "internalType": "uint64"
      },
      {
        "name": "agent",
        "type": "address",
        "indexed": true,
        "internalType": "address"
      },
      {
        "name": "vendor",
        "type": "address",
        "indexed": false,
        "internalType": "address"
      },
      {
        "name": "receiptId",
        "type": "uint64",
        "indexed": false,
        "internalType": "uint64"
      },
      {
        "name": "encClearedHandle",
        "type": "bytes32",
        "indexed": false,
        "internalType": "bytes32"
      },
      {
        "name": "encClearedPriceHandle",
        "type": "bytes32",
        "indexed": false,
        "internalType": "bytes32"
      }
    ],
    "anonymous": false
  },
  {
    "type": "error",
    "name": "InvalidQuote",
    "inputs": []
  },
  {
    "type": "error",
    "name": "InvalidTtl",
    "inputs": []
  },
  {
    "type": "error",
    "name": "InvalidVaultId",
    "inputs": []
  },
  {
    "type": "error",
    "name": "InvalidVendor",
    "inputs": []
  },
  {
    "type": "error",
    "name": "NotVendor",
    "inputs": []
  },
  {
    "type": "error",
    "name": "QuoteAlreadyCancelled",
    "inputs": []
  },
  {
    "type": "error",
    "name": "QuoteAlreadySettled",
    "inputs": []
  },
  {
    "type": "error",
    "name": "QuoteExpired",
    "inputs": []
  },
  {
    "type": "error",
    "name": "QuoteNotSettled",
    "inputs": []
  },
  {
    "type": "error",
    "name": "ReentrancyGuardReentrantCall",
    "inputs": []
  },
  {
    "type": "error",
    "name": "SenderNotAllowedToUseHandle",
    "inputs": [
      {
        "name": "handle",
        "type": "bytes32",
        "internalType": "bytes32"
      },
      {
        "name": "sender",
        "type": "address",
        "internalType": "address"
      }
    ]
  },
  {
    "type": "error",
    "name": "UnauthorizedAuditorGrant",
    "inputs": []
  },
  {
    "type": "error",
    "name": "VaultMismatch",
    "inputs": []
  },
  {
    "type": "error",
    "name": "ZamaProtocolUnsupported",
    "inputs": []
  },
  {
    "type": "error",
    "name": "ZeroAddress",
    "inputs": []
  }
] as const;

export const USDC_MOCK_ABI = [
  {
    type: "function",
    name: "mint",
    stateMutability: "nonpayable",
    inputs: [
      { name: "to", type: "address" },
      { name: "amount", type: "uint256" }
    ],
    outputs: []
  },
  {
    type: "function",
    name: "approve",
    stateMutability: "nonpayable",
    inputs: [
      { name: "spender", type: "address" },
      { name: "amount", type: "uint256" }
    ],
    outputs: [{ name: "", type: "bool" }]
  },
  {
    type: "function",
    name: "allowance",
    stateMutability: "view",
    inputs: [
      { name: "owner", type: "address" },
      { name: "spender", type: "address" }
    ],
    outputs: [{ name: "", type: "uint256" }]
  },
  {
    type: "function",
    name: "balanceOf",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ name: "", type: "uint256" }]
  },
  {
    type: "function",
    name: "decimals",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint8" }]
  }
] as const;

export const CUSDC_MOCK_ABI = [
  {
    type: "function",
    name: "wrap",
    stateMutability: "nonpayable",
    inputs: [
      { name: "to", type: "address" },
      { name: "amount", type: "uint256" }
    ],
    outputs: []
  },
  {
    type: "function",
    name: "setOperator",
    stateMutability: "nonpayable",
    inputs: [
      { name: "operator", type: "address" },
      { name: "until", type: "uint48" }
    ],
    outputs: []
  },
  {
    type: "function",
    name: "isOperator",
    stateMutability: "view",
    inputs: [
      { name: "holder", type: "address" },
      { name: "spender", type: "address" }
    ],
    outputs: [{ name: "", type: "bool" }]
  },
  {
    type: "function",
    name: "confidentialBalanceOf",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ name: "", type: "bytes32" }]
  },
  {
    type: "function",
    name: "confidentialTotalSupply",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "bytes32" }]
  },
  {
    type: "function",
    name: "decimals",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint8" }]
  }
] as const;
