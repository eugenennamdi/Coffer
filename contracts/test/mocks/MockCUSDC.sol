// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, ebool, euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {Impl} from "@fhevm/solidity/lib/Impl.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IERC7984} from "../../src/IERC7984.sol";

/// @title MockCUSDC
/// @notice Faithful ERC-7984 mock for local in-memory FHEVM Foundry tests, including real
///         FHE silent-zero transfer semantics, operator expiry, and ACL enforcement.
contract MockCUSDC is ZamaBscConfig, IERC7984 {
    error UnauthorizedSpender(address holder, address spender);
    error UnauthorizedCiphertext(bytes32 handle, address sender);

    mapping(address => euint64) private _balances;
    mapping(address => mapping(address => uint48)) private _operators;
    euint64 private _totalSupply;

    function name() external pure returns (string memory) {
        return "Confidential USDC (Mock)";
    }

    function symbol() external pure returns (string memory) {
        return "cUSDCMock";
    }

    function decimals() external pure returns (uint8) {
        return 6;
    }

    function confidentialBalanceOf(address account) external view returns (euint64) {
        return _balances[account];
    }

    function confidentialTotalSupply() external view returns (euint64) {
        return _totalSupply;
    }

    function isOperator(address holder, address spender) public view returns (bool) {
        return holder == spender || block.timestamp <= _operators[holder][spender];
    }

    function setOperator(address operator, uint48 until) external {
        _operators[msg.sender][operator] = until;
    }

    function mint(address to, uint64 amount) external {
        euint64 amt = FHE.asEuint64(amount);
        euint64 cur = FHE.isInitialized(_balances[to]) ? _balances[to] : FHE.asEuint64(0);
        euint64 next = FHE.add(cur, amt);
        _balances[to] = next;
        Impl.allow(euint64.unwrap(next), address(this));
        Impl.allow(euint64.unwrap(next), to);

        euint64 curSupply = FHE.isInitialized(_totalSupply) ? _totalSupply : FHE.asEuint64(0);
        _totalSupply = FHE.add(curSupply, amt);
        Impl.allow(euint64.unwrap(_totalSupply), address(this));
    }

    function confidentialTransfer(address to, euint64 amount) external returns (euint64 transferred) {
        _requireAllowed(amount);
        transferred = _transfer(msg.sender, to, amount);
    }

    function confidentialTransfer(address to, externalEuint64 encryptedAmount, bytes calldata inputProof)
        external
        returns (euint64 transferred)
    {
        euint64 amount = FHE.fromExternal(encryptedAmount, inputProof);
        transferred = _transfer(msg.sender, to, amount);
    }

    function confidentialTransferFrom(address from, address to, euint64 amount)
        external
        returns (euint64 transferred)
    {
        if (!isOperator(from, msg.sender)) revert UnauthorizedSpender(from, msg.sender);
        _requireAllowed(amount);
        transferred = _transfer(from, to, amount);
    }

    function confidentialTransferFrom(
        address from,
        address to,
        externalEuint64 encryptedAmount,
        bytes calldata inputProof
    ) external returns (euint64 transferred) {
        if (!isOperator(from, msg.sender)) revert UnauthorizedSpender(from, msg.sender);
        euint64 amount = FHE.fromExternal(encryptedAmount, inputProof);
        transferred = _transfer(from, to, amount);
    }

    function _requireAllowed(euint64 amount) private view {
        bytes32 h = euint64.unwrap(amount);
        if (h == bytes32(0) || !Impl.isAllowed(h, msg.sender)) {
            revert UnauthorizedCiphertext(h, msg.sender);
        }
    }

    function _transfer(address from, address to, euint64 amount) private returns (euint64 transferred) {
        euint64 fromBal = FHE.isInitialized(_balances[from]) ? _balances[from] : FHE.asEuint64(0);
        ebool hasEnough = FHE.ge(fromBal, amount);
        transferred = FHE.select(hasEnough, amount, FHE.asEuint64(0));

        euint64 newFromBal = FHE.sub(fromBal, transferred);
        _balances[from] = newFromBal;
        Impl.allow(euint64.unwrap(newFromBal), address(this));
        Impl.allow(euint64.unwrap(newFromBal), from);

        euint64 toBal = FHE.isInitialized(_balances[to]) ? _balances[to] : FHE.asEuint64(0);
        euint64 newToBal = FHE.add(toBal, transferred);
        _balances[to] = newToBal;
        Impl.allow(euint64.unwrap(newToBal), address(this));
        Impl.allow(euint64.unwrap(newToBal), to);

        bytes32 txHandle = euint64.unwrap(transferred);
        Impl.allow(txHandle, address(this));
        Impl.allow(txHandle, from);
        Impl.allow(txHandle, to);
        Impl.allowTransient(txHandle, msg.sender);
    }
}
