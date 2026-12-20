// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {CofferVault} from "../src/CofferVault.sol";
import {CofferRFQ} from "../src/CofferRFQ.sol";

/// @title DeployCofferTestnet
/// @notice Deploys CofferVault and CofferRFQ to BNB Smart Chain Testnet (chainId 97)
///         wired to Zama's official ERC-7984 cUSDCMock.
/// @dev BSC Testnet RPC reports 0 gwei EIP-1559 base fee; ALWAYS broadcast with:
///      export PATH="$HOME/.foundry/bin:$PATH"
///      forge script script/DeployCofferTestnet.s.sol:DeployCofferTestnet \
///        --rpc-url bsc_testnet --broadcast --legacy --with-gas-price 1gwei --verify -vvvv
contract DeployCofferTestnet is Script {
    /// @notice Official Zama ERC-7984 cUSDCMock on BNB Smart Chain Testnet (chainId 97).
    address public constant BSC_TESTNET_CUSDC = 0xbD875FBC6048461f703691793049Da082CeF9e78;

    function run() external returns (CofferVault vault, CofferRFQ rfq) {
        address cusdc = vm.envOr("CUSDC_ADDRESS", BSC_TESTNET_CUSDC);
        require(cusdc != address(0), "CUSDC_ADDRESS cannot be zero");

        uint256 deployerKey = vm.envOr("PRIVATE_KEY", uint256(0));
        if (deployerKey == 0) {
            deployerKey = vm.envUint("DEPLOYER_PRIVATE_KEY");
        }
        address deployer = vm.addr(deployerKey);

        console2.log("=== Coffer Testnet Deployment ===");
        console2.log("Chain ID:        ", block.chainid);
        console2.log("Deployer:        ", deployer);
        console2.log("Deployer tBNB:   ", deployer.balance);
        console2.log("ERC-7984 cUSDC:  ", cusdc);

        vm.startBroadcast(deployerKey);

        vault = new CofferVault(cusdc);
        rfq = new CofferRFQ(address(vault));

        vm.stopBroadcast();

        require(address(vault.CUSDC()) == cusdc, "Vault CUSDC mismatch");
        require(address(rfq.VAULT()) == address(vault), "RFQ VAULT mismatch");
        if (block.chainid == 97) {
            require(vault.confidentialProtocolId() == 10001, "Unexpected vault protocolId");
            require(rfq.confidentialProtocolId() == 10001, "Unexpected RFQ protocolId");
        }

        console2.log("CofferVault:     ", address(vault));
        console2.log("CofferRFQ:       ", address(rfq));
        console2.log("Protocol ID:     ", vault.confidentialProtocolId());
        console2.log("Vault BscScan:   ", string.concat("https://testnet.bscscan.com/address/", vm.toString(address(vault))));
        console2.log("RFQ BscScan:     ", string.concat("https://testnet.bscscan.com/address/", vm.toString(address(rfq))));
    }
}
