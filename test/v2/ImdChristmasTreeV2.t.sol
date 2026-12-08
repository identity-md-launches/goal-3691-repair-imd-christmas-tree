// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Test} from "forge-std/Test.sol";
import {ImdChristmasTreeV2 as Tree} from "../../src/v2/ImdChristmasTreeV2.sol";

contract ImdChristmasTreeV2Test is Test {
    // Synthetic local fixtures only. These addresses, timings, digests and shares are not deployment terms.
    uint256 private constant WINDOW = 7 days;
    address private constant JUDGE = address(0x101);
    address private constant ALICE = address(0x102);
    address private constant BOB = address(0x103);

    Tree private tree;
    uint256 private end;

    function setUp() public {
        tree = new Tree(address(this));
        end = block.timestamp + 1 days;
        vm.deal(ALICE, 1 ether);
        vm.deal(BOB, 1 ether);
    }

    receive() external payable {}

    function configureWithoutRule() private {
        tree.setDeadline(end);
        tree.setJudge(JUDGE);
        tree.setSettlementWindow(WINDOW);
        uint16[10] memory shares;
        for (uint256 i; i < 10; ++i) {
            shares[i] = 1_000;
        }
        tree.setWinnerSharesBps(shares);
        tree.setJudgingPolicy(sha256("synthetic policy"), "");
        tree.setSlotData(1, sha256("synthetic slots"));
    }

    function open(Tree.FailureRule rule) private {
        configureWithoutRule();
        tree.setFailureRule(rule);
        tree.freezeTerms();
        tree.launch();
    }

    function buy(address buyer, uint16 slot, string memory wish, address referrer) private {
        vm.prank(buyer);
        tree.buy{value: 0.001 ether}(slot, 1, 0, wish, referrer);
    }

    function freeWishes(uint256 count) private returns (uint256[10] memory ids) {
        for (uint256 i; i < count; ++i) {
            vm.prank(address(uint160(0x200 + i)));
            tree.submitWish("synthetic free wish");
            ids[i] = i;
        }
    }

    function assertReserve(uint256 expectedGift, uint256 expectedPull) private view {
        (uint256 gift, uint256 pull, uint256 total) = tree.reserveLiabilities();
        assertEq(gift, expectedGift);
        assertEq(pull, expectedPull);
        assertEq(total, gift + pull);
        assertEq(address(tree).balance, total);
    }

    function testFreezeRequiresExplicitRuleAndSeparateLaunch() public {
        configureWithoutRule();
        assertFalse(tree.failureRuleConfigured());
        assertFalse(tree.termsFrozen());
        vm.expectRevert(Tree.InvalidConfiguration.selector);
        tree.freezeTerms();
        vm.expectRevert(Tree.UnsupportedFailureRule.selector);
        tree.setFailureRule(Tree.FailureRule.KeepOpen);

        tree.setFailureRule(Tree.FailureRule.RefundBuyers);
        assertTrue(tree.failureRuleConfigured());
        vm.expectRevert(Tree.InvalidConfiguration.selector);
        tree.launch();

        tree.freezeTerms();
        assertTrue(tree.termsFrozen());
        assertFalse(tree.launched());
        vm.expectRevert(Tree.NotOpen.selector);
        tree.submitWish("closed");
        vm.expectRevert(Tree.NotOpen.selector);
        buy(ALICE, 0, "", address(0));
        vm.warp(end);
        vm.expectRevert(Tree.InvalidConfiguration.selector);
        tree.launch();
        assertFalse(tree.refundsAvailable());
    }

    function testUnauthorizedEditsFreezeAndLaunch() public {
        vm.startPrank(ALICE);
        vm.expectRevert(Tree.Unauthorized.selector);
        tree.setFailureRule(Tree.FailureRule.RefundBuyers);
        vm.expectRevert(Tree.Unauthorized.selector);
        tree.freezeTerms();
        vm.stopPrank();

        configureWithoutRule();
        tree.setFailureRule(Tree.FailureRule.RefundBuyers);
        tree.freezeTerms();
        vm.prank(ALICE);
        vm.expectRevert(Tree.Unauthorized.selector);
        tree.launch();
    }

    function testFrozenTermsAndJudgeIndependenceSurviveOwnershipTransfer() public {
        configureWithoutRule();
        tree.setFailureRule(Tree.FailureRule.RefundBuyers);
        tree.transferOwnership(JUDGE);
        vm.expectRevert(Tree.InvalidConfiguration.selector);
        tree.freezeTerms();
        tree.transferOwnership(ALICE);
        tree.freezeTerms();

        vm.expectRevert(Tree.InvalidConfiguration.selector);
        tree.transferOwnership(JUDGE);
        vm.prank(ALICE);
        tree.acceptOwnership();
        assertEq(tree.feeBeneficiary(), address(this));

        bytes32 replacement = sha256("replacement");
        vm.startPrank(ALICE);
        vm.expectRevert(Tree.Frozen.selector);
        tree.setDeadline(end + 1);
        vm.expectRevert(Tree.Frozen.selector);
        tree.setJudge(BOB);
        vm.expectRevert(Tree.Frozen.selector);
        tree.setSettlementWindow(1);
        vm.expectRevert(Tree.Frozen.selector);
        tree.setFailureRule(Tree.FailureRule.RefundAtSettlementEnd);
        vm.expectRevert(Tree.Frozen.selector);
        tree.setJudgingPolicy(replacement, "");
        vm.expectRevert(Tree.Frozen.selector);
        tree.setSlotData(2, replacement);
        uint16[10] memory shares;
        vm.expectRevert(Tree.Frozen.selector);
        tree.setWinnerSharesBps(shares);
        vm.expectRevert(Tree.Frozen.selector);
        tree.freezeTerms();
        tree.launch();
        vm.stopPrank();
    }

    function testLegacyEntryShortfallAndExactPerBuyerRefunds() public {
        open(Tree.FailureRule.RefundBuyers);
        buy(ALICE, 0, "paid wish", address(0));
        buy(BOB, 1, "", ALICE);
        buy(BOB, 2, "", BOB);
        vm.expectRevert(Tree.SlotTaken.selector);
        buy(ALICE, 1, "", address(0));
        assertEq(tree.wishCount(), 1);
        assertEq(tree.claimable(ALICE), 0.00025 ether);
        assertEq(tree.claimable(address(this)), 0.00045 ether);
        assertReserve(0.0023 ether, 0.0007 ether);

        vm.warp(end - 1);
        assertEq(tree.refundableAmount(BOB), 0);
        vm.warp(end);
        assertEq(tree.refundableAmount(ALICE), 0.00085 ether);
        assertEq(tree.refundableAmount(BOB), 0.00145 ether);
        vm.prank(BOB);
        tree.refund();
        assertEq(tree.claimable(BOB), 0.00145 ether);
        assertEq(tree.refundableAmount(BOB), 0);
        vm.prank(BOB);
        vm.expectRevert(Tree.NothingToClaim.selector);
        tree.refund();
        assertReserve(0.00085 ether, 0.00215 ether);
        vm.prank(BOB);
        tree.claim();
        assertReserve(0.00085 ether, 0.0007 ether);
        vm.prank(ALICE);
        tree.refund();
        assertEq(tree.claimable(ALICE), 0.0011 ether);
        assertReserve(0, 0.00155 ether);
    }

    function testDeferredEntryShortfallWaitsForTimeout() public {
        open(Tree.FailureRule.RefundAtSettlementEnd);
        buy(ALICE, 0, "", address(0));
        uint256[10] memory ids = freeWishes(9);

        vm.warp(end);
        assertFalse(tree.refundsAvailable());
        vm.prank(JUDGE);
        vm.expectRevert(Tree.SettlementUnavailable.selector);
        tree.settle(ids);
        vm.warp(end + WINDOW - 1);
        vm.prank(ALICE);
        vm.expectRevert(Tree.RefundUnavailable.selector);
        tree.refund();
        vm.warp(end + WINDOW);
        assertEq(tree.refundableAmount(ALICE), 0.00085 ether);
    }

    function testLegacyJudgeShortfallOpensRefundsImmediately() public {
        checkJudgeShortfall(Tree.FailureRule.RefundBuyers, true);
    }

    function testDeferredJudgeShortfallClosesSettlementButRefundsWait() public {
        checkJudgeShortfall(Tree.FailureRule.RefundAtSettlementEnd, false);
    }

    function checkJudgeShortfall(Tree.FailureRule rule, bool immediate) private {
        open(rule);
        uint256[10] memory ids = freeWishes(10);
        buy(ALICE, 0, "", address(0));

        vm.warp(end - 1);
        vm.prank(JUDGE);
        vm.expectRevert(Tree.RefundUnavailable.selector);
        tree.declareShortfall();
        vm.warp(end);
        vm.prank(BOB);
        vm.expectRevert(Tree.Unauthorized.selector);
        tree.declareShortfall();
        vm.prank(JUDGE);
        tree.declareShortfall();
        assertTrue(tree.shortfallDeclared());
        assertEq(tree.refundsAvailable(), immediate);
        vm.prank(JUDGE);
        vm.expectRevert(Tree.SettlementUnavailable.selector);
        tree.settle(ids);
        vm.warp(end + WINDOW - 1);
        assertEq(tree.refundsAvailable(), immediate);
        vm.warp(end + WINDOW);
        vm.prank(ALICE);
        tree.refund();
        assertEq(uint256(tree.outcome()), uint256(Tree.Outcome.Refunding));
        assertReserve(0, 0.001 ether);
    }

    function testLegacyTimeoutDisablesSettlement() public {
        checkTimeout(Tree.FailureRule.RefundBuyers);
    }

    function testDeferredTimeoutDisablesSettlement() public {
        checkTimeout(Tree.FailureRule.RefundAtSettlementEnd);
    }

    function checkTimeout(Tree.FailureRule rule) private {
        open(rule);
        uint256[10] memory ids = freeWishes(10);
        buy(ALICE, 0, "", address(0));
        vm.warp(end + WINDOW - 1);
        assertFalse(tree.refundsAvailable());
        vm.warp(end + WINDOW);
        assertTrue(tree.refundsAvailable());
        vm.prank(JUDGE);
        vm.expectRevert(Tree.SettlementUnavailable.selector);
        tree.settle(ids);
        vm.prank(ALICE);
        tree.refund();
        vm.prank(JUDGE);
        vm.expectRevert(Tree.SettlementUnavailable.selector);
        tree.settle(ids);
        assertReserve(0, 0.001 ether);
    }

    function testLegacySettlementExcludesRefunds() public {
        checkSettlement(Tree.FailureRule.RefundBuyers);
    }

    function testDeferredSettlementExcludesRefunds() public {
        checkSettlement(Tree.FailureRule.RefundAtSettlementEnd);
    }

    function checkSettlement(Tree.FailureRule rule) private {
        open(rule);
        uint256[10] memory ids = freeWishes(10);
        buy(ALICE, 0, "paid wish", address(0));
        vm.warp(end + WINDOW - 1);
        vm.prank(JUDGE);
        tree.settle(ids);
        assertEq(uint256(tree.outcome()), uint256(Tree.Outcome.Settled));
        assertEq(tree.claimable(address(0x200)), 0.000085 ether);
        assertEq(tree.treasuryContribution(ALICE), 0.00085 ether);
        assertReserve(0, 0.001 ether);
        vm.warp(end + WINDOW);
        assertFalse(tree.refundsAvailable());
        assertEq(tree.refundableAmount(ALICE), 0);
        vm.prank(ALICE);
        vm.expectRevert(Tree.RefundUnavailable.selector);
        tree.refund();
        vm.prank(address(0x200));
        tree.claim();
        assertReserve(0, 0.000915 ether);
    }
}
