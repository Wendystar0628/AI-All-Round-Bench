import Mathlib.NumberTheory.MulChar.Duality
import Mathlib.RingTheory.RootsOfUnity.AlgebraicallyClosed
import Mathlib.FieldTheory.IsAlgClosed.AlgebraicClosure
import Mathlib.FieldTheory.Finite.Basic
import Mathlib.NumberTheory.ArithmeticFunction.Misc
import Mathlib.Data.Finset.NatDivisors

open Finset
open scoped Pointwise

/-- A function of period `p - 1` can be summed using only the power sums. -/
lemma sum_periodic (p : ℕ) [Fact p.Prime] (s : Finset ℕ) {F : Type*} [Field F]
    [Algebra (ZMod p) F] (ha : ∀ x : ZMod p, ∑ d ∈ s, x ^ d = (s.card : ZMod p) * x)
    (h : ℕ → F) (hper : ∀ d, h d = h (d % (p - 1))) :
    ∑ d ∈ s, h d = (s.card : F) * h 1 := by
  have hp : p.Prime := Fact.out
  have hp2 := hp.two_le
  set φ := algebraMap (ZMod p) F with hφ
  set H : (ZMod p)ˣ → F := fun x =>
    ∑ j ∈ range (p - 1), h j * φ ((x : ZMod p) ^ (p - 1 - j)) with hH
  have key : ∀ d, ∑ x : (ZMod p)ˣ, φ ((x : ZMod p) ^ d) * H x = -h d := by
    intro d
    have h1 : ∀ x : (ZMod p)ˣ, φ ((x : ZMod p) ^ d) * H x
        = ∑ j ∈ range (p - 1), h j * φ ((x : ZMod p) ^ (d + (p - 1 - j))) := by
      intro x
      rw [hH, mul_sum]
      refine sum_congr rfl fun j _ => ?_
      rw [pow_add, map_mul]
      ring
    simp only [h1]
    rw [sum_comm]
    have h2 : ∀ j ∈ range (p - 1),
        ∑ x : (ZMod p)ˣ, h j * φ ((x : ZMod p) ^ (d + (p - 1 - j)))
          = if d % (p - 1) = j then -h j else 0 := by
      intro j hj
      rw [mem_range] at hj
      rw [← mul_sum, ← map_sum, FiniteField.sum_pow_units (ZMod p), ZMod.card]
      have hiff : p - 1 ∣ d + (p - 1 - j) ↔ d % (p - 1) = j := by
        constructor
        · intro hdvd
          have h3 : (d + (p - 1 - j) + j) % (p - 1) = j := by
            rw [Nat.add_mod, Nat.mod_eq_zero_of_dvd hdvd, zero_add, Nat.mod_mod,
              Nat.mod_eq_of_lt hj]
          rwa [show d + (p - 1 - j) + j = d + (p - 1) by omega, Nat.add_mod_right] at h3
        · intro h3
          have h4 := Nat.div_add_mod d (p - 1)
          rw [h3] at h4
          have h5 : d + (p - 1 - j) = (p - 1) * (d / (p - 1) + 1) := by
            rw [Nat.mul_add, mul_one]
            omega
          rw [h5]
          exact dvd_mul_right _ _
      by_cases hc : d % (p - 1) = j
      · rw [ite_cond_eq_true _ _ (eq_true (hiff.mpr hc)),
          ite_cond_eq_true _ _ (eq_true hc), map_neg, map_one, mul_neg, mul_one]
      · rw [ite_cond_eq_false _ _ (eq_false (mt hiff.mp hc)),
          ite_cond_eq_false _ _ (eq_false hc), map_zero, mul_zero]
    rw [sum_congr rfl h2, sum_ite_eq]
    have hmem : d % (p - 1) ∈ range (p - 1) := mem_range.mpr (Nat.mod_lt _ (by omega))
    rw [ite_cond_eq_true _ _ (eq_true hmem), ← hper]
  have e : ∀ d, h d = -∑ x : (ZMod p)ˣ, φ ((x : ZMod p) ^ d) * H x := by
    intro d
    rw [key, neg_neg]
  calc ∑ d ∈ s, h d
      = -∑ x : (ZMod p)ˣ, (∑ d ∈ s, φ ((x : ZMod p) ^ d)) * H x := by
        rw [sum_congr rfl (fun d _ => e d), sum_neg_distrib, sum_comm]
        simp only [sum_mul]
    _ = -∑ x : (ZMod p)ˣ, (s.card : F) * (φ ((x : ZMod p) ^ 1) * H x) := by
        congr 1
        refine sum_congr rfl fun x _ => ?_
        rw [← map_sum, ha, map_mul, map_natCast, pow_one, mul_assoc]
    _ = (s.card : F) * h 1 := by
        rw [← mul_sum, key, mul_neg, neg_neg]

lemma sum_divisors_prime_mul {M : Type*} [AddCommMonoid M] (q m : ℕ) (hq : q.Prime)
    (hqm : ¬ q ∣ m) (f : ℕ → M) :
    ∑ d ∈ (q * m).divisors, f d = ∑ d ∈ m.divisors, f d + ∑ d ∈ m.divisors, f (q * d) := by
  have h1 : (q * m).divisors = m.divisors ∪ m.divisors.image (fun d => q * d) := by
    rw [Nat.divisors_mul, hq.divisors]
    ext x
    simp only [mem_mul, mem_insert, mem_singleton, mem_union, mem_image]
    constructor
    · rintro ⟨y, hy | hy, z, hz, rfl⟩
      · rw [hy, one_mul]
        exact Or.inl hz
      · exact Or.inr ⟨z, hz, by rw [hy]⟩
    · rintro (hx | ⟨z, hz, rfl⟩)
      · exact ⟨1, Or.inl rfl, x, hx, one_mul _⟩
      · exact ⟨q, Or.inr rfl, z, hz, rfl⟩
  have hdisj : Disjoint m.divisors (m.divisors.image (fun d => q * d)) := by
    rw [disjoint_left]
    intro x hx hx'
    rw [mem_image] at hx'
    obtain ⟨z, _, rfl⟩ := hx'
    exact hqm (dvd_trans (dvd_mul_right q z) (Nat.dvd_of_mem_divisors hx))
  rw [h1, sum_union hdisj, sum_image]
  intro a _ b _ hab
  exact Nat.eq_of_mul_eq_mul_left hq.pos hab

theorem problem5 (n p r m : ℕ) (hn : 0 < n) (hs : Squarefree n)
    (hr : r.Prime) (hf : r = 2 ^ (2 ^ m) + 1)
    (hp : p.Prime) (hpn : p ∣ n) (hpr : Nat.ModEq r p 1)
    (ha : ∀ x : ℤ, (n : ℤ) ∣ (∑ d ∈ n.divisors, x ^ d) - (n.divisors.card : ℤ) * x) :
    ∀ d ∈ n.divisors, Nat.ModEq r d 1 := by
  haveI : Fact p.Prime := ⟨hp⟩
  haveI : Fact r.Prime := ⟨hr⟩
  have hp2 := hp.two_le
  -- the congruence modulo p
  have hx : ∀ x : ZMod p, ∑ d ∈ n.divisors, x ^ d = (n.divisors.card : ZMod p) * x := by
    intro x
    obtain ⟨y, rfl⟩ := ZMod.intCast_surjective x
    have h1 : (p : ℤ) ∣ (∑ d ∈ n.divisors, y ^ d) - (n.divisors.card : ℤ) * y :=
      dvd_trans (Int.natCast_dvd_natCast.mpr hpn) (ha y)
    rw [← ZMod.intCast_zmod_eq_zero_iff_dvd] at h1
    push_cast at h1
    exact sub_eq_zero.mp h1
  have hrp : r ∣ p - 1 := (Nat.modEq_iff_dvd' (by omega)).mp hpr.symm
  have hr1 : r ≤ p - 1 := Nat.le_of_dvd (by omega) hrp
  have h2r : 2 ≤ r := hr.two_le
  have hpodd : p ≠ 2 := by omega
  -- p does not divide the number of divisors
  have hcard : ∃ k, n.divisors.card = 2 ^ k := by
    refine ⟨n.primeFactors.card, ?_⟩
    rw [Nat.card_divisors hn.ne']
    refine prod_eq_pow_card fun q hq => ?_
    have hq' := Nat.mem_primeFactors.mp hq
    have h1 := hs.natFactorization_le_one q
    have h2 := hq'.1.factorization_pos_of_dvd hn.ne' hq'.2.1
    omega
  have h2ne : (2 : ZMod p) ≠ 0 := by
    intro h
    have h1 : ((2 : ℕ) : ZMod p) = 0 := by exact_mod_cast h
    rw [ZMod.natCast_eq_zero_iff] at h1
    have := Nat.le_of_dvd (by norm_num) h1
    omega
  have hcardne : (n.divisors.card : ZMod p) ≠ 0 := by
    obtain ⟨k, hk⟩ := hcard
    rw [hk]
    push_cast
    exact pow_ne_zero _ h2ne
  have hmodr : ∀ d, ((d % (p - 1) : ℕ) : ZMod r) = (d : ZMod r) := by
    intro d
    rw [ZMod.natCast_eq_natCast_iff]
    exact Nat.mod_mod_of_dvd d hrp
  -- every prime factor of n is 1 mod r
  have hprime : ∀ q : ℕ, q.Prime → q ∣ n → (q : ZMod r) = 1 := by
    intro q hq hqn
    obtain ⟨m', hm'⟩ := hqn
    have hqm : ¬ q ∣ m' := by
      intro h
      have h1 : q * q ∣ n := by
        rw [hm']
        exact mul_dvd_mul_left q h
      exact hq.not_isUnit (hs q h1)
    by_cases hq0 : (q : ZMod r) = 0
    · exfalso
      have hrq : r ∣ q := (ZMod.natCast_eq_zero_iff q r).mp hq0
      set h : ℕ → ZMod p := fun d => if (d : ZMod r) = 0 then 1 else 0 with hh
      have h1 := sum_periodic p n.divisors (F := ZMod p) hx h (fun d => by
        simp only [hh, hmodr])
      have h10 : h 1 = 0 := by
        simp only [hh, Nat.cast_one]
        rw [ite_cond_eq_false _ _ (eq_false one_ne_zero)]
      rw [h10, mul_zero, hm', sum_divisors_prime_mul q m' hq hqm] at h1
      have h2 : ∑ d ∈ m'.divisors, h d = 0 := by
        refine sum_eq_zero fun d hd => ?_
        have : (d : ZMod r) ≠ 0 := by
          intro hd0
          rw [ZMod.natCast_eq_zero_iff] at hd0
          have hrq' : r = q := (Nat.prime_dvd_prime_iff_eq hr hq).mp hrq
          exact hqm (hrq' ▸ dvd_trans hd0 (Nat.dvd_of_mem_divisors hd))
        simp only [hh]
        rw [ite_cond_eq_false _ _ (eq_false this)]
      have h3 : ∑ d ∈ m'.divisors, h (q * d) = (m'.divisors.card : ZMod p) := by
        rw [card_eq_sum_ones, Nat.cast_sum]
        refine sum_congr rfl fun d _ => ?_
        simp only [hh, Nat.cast_mul, hq0, zero_mul]
        simp
      rw [h2, h3, zero_add] at h1
      apply hcardne
      have h4 : n.divisors.card = m'.divisors.card + m'.divisors.card := by
        rw [card_eq_sum_ones, card_eq_sum_ones, hm', sum_divisors_prime_mul q m' hq hqm]
      rw [h4, Nat.cast_add, h1, add_zero]
    · by_contra hq1
      let F := AlgebraicClosure (ZMod p)
      have hunit : IsUnit (q : ZMod r) := isUnit_iff_ne_zero.mpr hq0
      -- the order of q is a power of two
      have hpow : (q : ZMod r) ^ (2 ^ (2 ^ m)) = 1 := by
        have h1 := ZMod.pow_card_sub_one_eq_one hq0
        rwa [show r - 1 = 2 ^ (2 ^ m) by omega] at h1
      haveI : NeZero ((Monoid.exponent (ZMod r)ˣ : ℕ) : F) := by
        refine ⟨?_⟩
        have hdvd : Monoid.exponent (ZMod r)ˣ ∣ 2 ^ (2 ^ m) := by
          have h1 := Group.exponent_dvd_card (G := (ZMod r)ˣ)
          rwa [ZMod.card_units, show r - 1 = 2 ^ (2 ^ m) by omega] at h1
        obtain ⟨k, _, hk⟩ := (Nat.dvd_prime_pow Nat.prime_two).mp hdvd
        rw [hk, Nat.cast_pow]
        refine pow_ne_zero _ ?_
        intro h
        apply h2ne
        apply (algebraMap (ZMod p) F).injective
        rw [map_zero, map_ofNat]
        exact_mod_cast h
      obtain ⟨χ, hχ⟩ := MulChar.exists_apply_ne_one_of_hasEnoughRootsOfUnity (ZMod r) F hq1
      -- a character with value -1 at q
      have hex : ∃ ψ : ZMod r →* F, ψ (q : ZMod r) = -1 ∧ ψ 0 = 0 := by
        have h1 : ∃ k, χ (q : ZMod r) ^ (2 ^ k) = 1 :=
          ⟨2 ^ m, by rw [← map_pow, hpow, map_one]⟩
        classical
        set k := Nat.find h1 with hk
        have hk1 : χ (q : ZMod r) ^ (2 ^ k) = 1 := Nat.find_spec h1
        have hk0 : k ≠ 0 := by
          intro h
          rw [h, pow_zero, pow_one] at hk1
          exact hχ hk1
        have hk2 : χ (q : ZMod r) ^ (2 ^ (k - 1)) ≠ 1 := Nat.find_min h1 (by omega)
        have hk3 : χ (q : ZMod r) ^ (2 ^ (k - 1)) = -1 := by
          have h2 : (χ (q : ZMod r) ^ (2 ^ (k - 1))) ^ 2 = 1 := by
            rw [← pow_mul, ← pow_succ, show k - 1 + 1 = k by omega, hk1]
          exact (sq_eq_one_iff.mp h2).resolve_left hk2
        refine ⟨(powMonoidHom (2 ^ (k - 1))).comp χ.toMonoidHom, ?_, ?_⟩
        · exact hk3
        · show (χ 0) ^ (2 ^ (k - 1)) = 0
          rw [χ.map_nonunit not_isUnit_zero, zero_pow (pow_ne_zero _ two_ne_zero)]
      obtain ⟨ψ, hψq, _⟩ := hex
      have h1 := sum_periodic p n.divisors (F := F) hx (fun d => ψ (d : ZMod r)) (fun d => by
        simp only [hmodr])
      have h2 : ∑ d ∈ n.divisors, ψ (d : ZMod r) = 0 := by
        rw [hm', sum_divisors_prime_mul q m' hq hqm, ← sum_add_distrib]
        refine sum_eq_zero fun d _ => ?_
        rw [Nat.cast_mul, map_mul, hψq, neg_one_mul, add_neg_cancel]
      rw [h2, Nat.cast_one, map_one, mul_one] at h1
      apply hcardne
      apply (algebraMap (ZMod p) F).injective
      rw [map_natCast, map_zero]
      exact h1.symm
  -- conclusion
  intro d hd
  rw [← ZMod.natCast_eq_natCast_iff, Nat.cast_one]
  have hdn := Nat.dvd_of_mem_divisors hd
  clear hd
  induction d using induction_on_primes with
  | zero =>
    rw [zero_dvd_iff] at hdn
    omega
  | one => simp
  | prime_mul q a hq ih =>
    rw [Nat.cast_mul, hprime q hq (dvd_trans (dvd_mul_right _ _) hdn),
      ih (dvd_trans (dvd_mul_left _ _) hdn), one_mul]
