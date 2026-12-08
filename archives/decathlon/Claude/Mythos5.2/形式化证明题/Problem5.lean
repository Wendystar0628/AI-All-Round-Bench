import Mathlib.FieldTheory.Finite.Basic
import Mathlib.NumberTheory.ArithmeticFunction.Misc
import Mathlib.Data.Nat.Squarefree
import Mathlib.Data.Nat.Factorization.Induction
import Mathlib.Tactic

open Finset

/-- The number of divisors of a squarefree number is a power of two. -/
lemma p5_card_div (n : ℕ) (hs : Squarefree n) : ∃ w, n.divisors.card = 2 ^ w := by
  refine ⟨n.primeFactors.card, ?_⟩
  rw [Nat.card_divisors hs.ne_zero]
  rw [Finset.prod_congr rfl (g := fun _ => 2)]
  · rw [Finset.prod_const]
  · intro q hq
    rw [Nat.factorization_eq_one_of_squarefree hs (Nat.prime_of_mem_primeFactors hq)
      (Nat.dvd_of_mem_primeFactors hq)]

/-- Multiplying / dividing by a prime factor is an involution on the divisors. -/
lemma p5_invol (n q : ℕ) (hn : 0 < n) (hs : Squarefree n) (hq : q.Prime) (hqn : q ∣ n)
    (Q : ℕ → Prop) [DecidablePred Q]
    (hQ : ∀ d, d ∣ n → ¬ q ∣ d → (Q (d * q) ↔ ¬ Q d)) :
    2 * (n.divisors.filter Q).card = n.divisors.card := by
  classical
  set σ : ℕ → ℕ := fun d => if q ∣ d then d / q else d * q with hσ
  have hσ1 : ∀ d, q ∣ d → σ d = d / q := fun d h => if_pos h
  have hσ2 : ∀ d, ¬ q ∣ d → σ d = d * q := fun d h => if_neg h
  have hnq : ∀ d, d ∣ n → q ∣ d → ¬ q ∣ d / q := by
    intro d hd hqd hqd'
    have h1 : q * q ∣ d := by
      obtain ⟨e, he⟩ := hqd'
      have := Nat.div_mul_cancel hqd
      rw [he] at this
      exact ⟨e, by rw [← this]; ring⟩
    have h2 := hs q (h1.trans hd)
    exact hq.one_lt.ne' (Nat.isUnit_iff.mp h2)
  have hmem : ∀ d, d ∣ n → σ d ∣ n := by
    intro d hd
    by_cases h : q ∣ d
    · rw [hσ1 d h]; exact (Nat.div_dvd_of_dvd h).trans hd
    · rw [hσ2 d h]
      exact Nat.Coprime.mul_dvd_of_dvd_of_dvd
        ((Nat.Prime.coprime_iff_not_dvd hq).mpr h).symm hd hqn
  have hflip : ∀ d, d ∣ n → (Q (σ d) ↔ ¬ Q d) := by
    intro d hd
    by_cases h : q ∣ d
    · rw [hσ1 d h]
      have h1 := hQ (d / q) ((Nat.div_dvd_of_dvd h).trans hd) (hnq d hd h)
      rw [Nat.div_mul_cancel h] at h1
      tauto
    · rw [hσ2 d h]; exact hQ d hd h
  have hinv : ∀ d, d ∣ n → σ (σ d) = d := by
    intro d hd
    by_cases h : q ∣ d
    · rw [hσ1 d h, hσ2 _ (hnq d hd h), Nat.div_mul_cancel h]
    · rw [hσ2 d h, hσ1 _ (dvd_mul_left q d), Nat.mul_div_cancel _ hq.pos]
  have hcard : (n.divisors.filter Q).card = (n.divisors.filter (fun d => ¬ Q d)).card := by
    apply Finset.card_nbij' σ σ
    · intro d hd
      have hd' := Finset.mem_filter.mp (Finset.mem_coe.mp hd)
      have hdn := Nat.dvd_of_mem_divisors hd'.1
      refine Finset.mem_coe.mpr (Finset.mem_filter.mpr
        ⟨Nat.mem_divisors.mpr ⟨hmem d hdn, hn.ne'⟩, ?_⟩)
      intro h
      exact ((hflip d hdn).mp h) hd'.2
    · intro d hd
      have hd' := Finset.mem_filter.mp (Finset.mem_coe.mp hd)
      have hdn := Nat.dvd_of_mem_divisors hd'.1
      refine Finset.mem_coe.mpr (Finset.mem_filter.mpr
        ⟨Nat.mem_divisors.mpr ⟨hmem d hdn, hn.ne'⟩, ?_⟩)
      exact (hflip d hdn).mpr hd'.2
    · intro d hd
      have hd' := Finset.mem_filter.mp (Finset.mem_coe.mp hd)
      exact hinv d (Nat.dvd_of_mem_divisors hd'.1)
    · intro d hd
      have hd' := Finset.mem_filter.mp (Finset.mem_coe.mp hd)
      exact hinv d (Nat.dvd_of_mem_divisors hd'.1)
  have := Finset.card_filter_add_card_filter_not (s := n.divisors) Q
  omega

lemma p5_count (n p : ℕ) [Fact p.Prime] (hpn : p ∣ n)
    (ha : ∀ x : ℤ, (n : ℤ) ∣ (∑ d ∈ n.divisors, x ^ d) - (n.divisors.card : ℤ) * x)
    (i : ℕ) (hi : ¬ (p - 1) ∣ (i + 1)) :
    p ∣ (n.divisors.filter (fun d => (p - 1) ∣ d + i)).card := by
  classical
  have hx : ∀ x : ZMod p, ∑ d ∈ n.divisors, x ^ d = (n.divisors.card : ZMod p) * x := by
    intro x
    obtain ⟨z, rfl⟩ := ZMod.intCast_surjective x
    have h1 := ha z
    have h2 : ((p : ℤ)) ∣ (∑ d ∈ n.divisors, z ^ d) - (n.divisors.card : ℤ) * z :=
      (Int.natCast_dvd_natCast.mpr hpn).trans h1
    have h3 := (ZMod.intCast_zmod_eq_zero_iff_dvd _ p).mpr h2
    push_cast at h3
    exact sub_eq_zero.mp h3
  have hsum : ∑ u : (ZMod p)ˣ, ((u : ZMod p)) ^ i * (∑ d ∈ n.divisors, (u : ZMod p) ^ d) =
      ∑ u : (ZMod p)ˣ, (u : ZMod p) ^ i * ((n.divisors.card : ZMod p) * u) := by
    refine Finset.sum_congr rfl fun u _ => by rw [hx]
  have hL : ∑ u : (ZMod p)ˣ, ((u : ZMod p)) ^ i * (∑ d ∈ n.divisors, (u : ZMod p) ^ d) =
      - ((n.divisors.filter (fun d => (p - 1) ∣ d + i)).card : ZMod p) := by
    simp_rw [Finset.mul_sum, ← pow_add]
    rw [Finset.sum_comm]
    have h1 : ∀ d ∈ n.divisors, ∑ u : (ZMod p)ˣ, (u : ZMod p) ^ (i + d) =
        if (p - 1) ∣ d + i then -1 else 0 := by
      intro d _
      have h2 := FiniteField.sum_pow_units (ZMod p) (i + d)
      rw [ZMod.card] at h2
      rw [h2, add_comm]
    rw [Finset.sum_congr rfl h1, Finset.sum_ite, Finset.sum_const_zero, add_zero,
      Finset.sum_const, nsmul_eq_mul, mul_neg, mul_one]
  have hR : ∑ u : (ZMod p)ˣ, (u : ZMod p) ^ i * ((n.divisors.card : ZMod p) * u) = 0 := by
    have h1 : ∀ u : (ZMod p)ˣ, (u : ZMod p) ^ i * ((n.divisors.card : ZMod p) * u) =
        (n.divisors.card : ZMod p) * (u : ZMod p) ^ (i + 1) := fun u => by ring
    simp_rw [h1]
    rw [← Finset.mul_sum]
    have h := FiniteField.sum_pow_units (ZMod p) (i + 1)
    rw [ZMod.card, if_neg hi] at h
    rw [h, mul_zero]
  rw [hL, hR] at hsum
  have h0 := neg_eq_zero.mp hsum
  exact (ZMod.natCast_eq_zero_iff _ _).mp h0

lemma p5_periodic (n p : ℕ) [Fact p.Prime] (hp3 : 3 ≤ p) (hpn : p ∣ n)
    (ha : ∀ x : ℤ, (n : ℤ) ∣ (∑ d ∈ n.divisors, x ^ d) - (n.divisors.card : ℤ) * x)
    (Q : ℕ → Prop) [DecidablePred Q]
    (hQ : ∀ d d', d % (p - 1) = d' % (p - 1) → (Q d ↔ Q d')) (hQ1 : ¬ Q 1) :
    p ∣ (n.divisors.filter Q).card := by
  classical
  obtain ⟨q, hq⟩ : ∃ q, q = p - 1 := ⟨_, rfl⟩
  rw [← hq] at hQ
  have hq2 : 2 ≤ q := by omega
  have hmaps : ((n.divisors.filter Q : Finset ℕ) : Set ℕ).MapsTo (fun d => d % q)
      (Finset.range q) := by
    intro d _
    simp only [Finset.coe_range, Set.mem_Iio]
    exact Nat.mod_lt _ (by omega)
  rw [Finset.card_eq_sum_card_fiberwise hmaps]
  apply Finset.dvd_sum
  intro j hj
  have hjq : j < q := Finset.mem_range.mp hj
  by_cases hQj : Q j
  · have hj1 : j ≠ 1 := by rintro rfl; exact hQ1 hQj
    have key : ∀ d, d % q = j ↔ q ∣ d + (q - j) := by
      intro d
      constructor
      · intro h
        have h1 := Nat.div_add_mod d q
        rw [h] at h1
        refine ⟨d / q + 1, ?_⟩
        rw [mul_add, mul_one]; omega
      · intro h
        have h1 := Nat.div_add_mod d q
        have h2 : d % q < q := Nat.mod_lt _ (by omega)
        have h3 : q ∣ d % q + (q - j) := by
          have h5 : d + (q - j) = q * (d / q) + (d % q + (q - j)) := by omega
          rw [h5] at h
          exact (Nat.dvd_add_right (dvd_mul_right _ _)).mp h
        have h4 : d % q + (q - j) = q := Nat.eq_of_dvd_of_lt_two_mul (by omega) h3 (by omega)
        omega
    have hfib : ((n.divisors.filter Q).filter (fun d => d % q = j)) =
        n.divisors.filter (fun d => q ∣ d + (q - j)) := by
      ext d
      simp only [Finset.mem_filter]
      constructor
      · rintro ⟨⟨hd, _⟩, h⟩
        exact ⟨hd, (key d).mp h⟩
      · rintro ⟨hd, h⟩
        have hdj := (key d).mpr h
        refine ⟨⟨hd, ?_⟩, hdj⟩
        exact (hQ d j (by rw [hdj, Nat.mod_eq_of_lt hjq])).mpr hQj
    rw [hfib, hq]
    apply p5_count n p hpn ha (p - 1 - j)
    intro hdvd
    rw [← hq] at hdvd
    have : q - j + 1 = q := Nat.eq_of_dvd_of_lt_two_mul (by omega) hdvd (by omega)
    omega
  · have hfib : ((n.divisors.filter Q).filter (fun d => d % q = j)) = ∅ := by
      apply Finset.filter_eq_empty_iff.mpr
      intro d hd h
      have hd' := (Finset.mem_filter.mp hd).2
      exact hQj ((hQ d j (by rw [h, Nat.mod_eq_of_lt hjq])).mp hd')
    rw [hfib, Finset.card_empty]
    exact dvd_zero _

theorem problem5 (n p r m : ℕ) (hn : 0 < n) (hs : Squarefree n)
    (hr : r.Prime) (hf : r = 2 ^ (2 ^ m) + 1)
    (hp : p.Prime) (hpn : p ∣ n) (hpr : Nat.ModEq r p 1)
    (ha : ∀ x : ℤ, (n : ℤ) ∣ (∑ d ∈ n.divisors, x ^ d) - (n.divisors.card : ℤ) * x) :
    ∀ d ∈ n.divisors, Nat.ModEq r d 1 := by
  classical
  have h2pow : 2 ≤ 2 ^ (2 ^ m) := by
    calc 2 = 2 ^ 1 := by norm_num
      _ ≤ 2 ^ (2 ^ m) := Nat.pow_le_pow_right (by norm_num) Nat.one_le_two_pow
  have hr3 : 3 ≤ r := by omega
  have hrp : r ∣ p - 1 := (Nat.modEq_iff_dvd' hp.one_le).mp hpr.symm
  have hp3 : 3 ≤ p := by
    have h1 : 0 < p - 1 := by have := hp.two_le; omega
    have := Nat.le_of_dvd h1 hrp
    omega
  haveI : Fact p.Prime := ⟨hp⟩
  haveI : Fact r.Prime := ⟨hr⟩
  haveI : Fact (2 < r) := ⟨by omega⟩
  obtain ⟨w, hw⟩ := p5_card_div n hs
  have contra : ∀ (q : ℕ) (Q : ℕ → Prop), q.Prime → q ∣ n →
      (∀ d, d ∣ n → ¬ q ∣ d → (Q (d * q) ↔ ¬ Q d)) →
      (∀ d d', d % r = d' % r → (Q d ↔ Q d')) → ¬ Q 1 → False := by
    intro q Q hq hqn hflip hper hQ1
    have h1 := p5_invol n q hn hs hq hqn Q hflip
    have h2 := p5_periodic n p hp3 hpn ha Q (by
      intro d d' hdd
      apply hper
      exact Nat.ModEq.of_dvd hrp hdd) hQ1
    have h3 : p ∣ 2 ^ w := by
      rw [← hw, ← h1]
      exact Dvd.dvd.mul_left h2 2
    have h4 := hp.dvd_of_dvd_pow h3
    have := Nat.le_of_dvd (by norm_num) h4
    omega
  by_cases hrn : r ∣ n
  · exfalso
    refine contra r (fun d => r ∣ d) hr hrn ?_ ?_ ?_
    · intro d _ hrd
      simp [hrd]
    · intro d d' h
      simp only [Nat.dvd_iff_mod_eq_zero, h]
    · intro h
      have := Nat.le_of_dvd one_pos h
      omega
  · have hne0 : ∀ d, d ∣ n → (d : ZMod r) ≠ 0 := by
      intro d hd h0
      exact hrn (((ZMod.natCast_eq_zero_iff d r).mp h0).trans hd)
    have hr1 : r - 1 = 2 ^ (2 ^ m) := by omega
    have hfermat : ∀ d, d ∣ n → (d : ZMod r) ^ (2 ^ (2 ^ m)) = 1 := by
      intro d hd
      have := ZMod.pow_card_sub_one_eq_one (hne0 d hd)
      rwa [hr1] at this
    have hex : ∃ t, ∀ d, d ∣ n → (d : ZMod r) ^ (2 ^ t) = 1 := ⟨2 ^ m, hfermat⟩
    obtain ⟨t, htspec, htmin⟩ : ∃ t, (∀ d, d ∣ n → (d : ZMod r) ^ (2 ^ t) = 1) ∧
        ∀ t' < t, ¬ ∀ d, d ∣ n → (d : ZMod r) ^ (2 ^ t') = 1 :=
      ⟨Nat.find hex, Nat.find_spec hex, fun t' ht' => Nat.find_min hex ht'⟩
    rcases Nat.eq_zero_or_pos t with ht0 | htpos
    · intro d hd
      have h1 := htspec d (Nat.dvd_of_mem_divisors hd)
      rw [ht0, pow_zero, pow_one] at h1
      have h2 : ((d : ℕ) : ZMod r) = ((1 : ℕ) : ZMod r) := by rw [h1, Nat.cast_one]
      exact (ZMod.natCast_eq_natCast_iff d 1 r).mp h2
    · exfalso
      obtain ⟨t', ht'⟩ : ∃ t', t = t' + 1 := ⟨t - 1, by omega⟩
      have hmin := htmin t' (by omega)
      have hpm : ∀ d, d ∣ n →
          (d : ZMod r) ^ (2 ^ t') = 1 ∨ (d : ZMod r) ^ (2 ^ t') = -1 := by
        intro d hd
        have h1 := htspec d hd
        rw [ht', pow_succ, pow_mul, sq] at h1
        exact mul_self_eq_one_iff.mp h1
      have hexq : ∃ q, q.Prime ∧ q ∣ n ∧ (q : ZMod r) ^ (2 ^ t') = -1 := by
        by_contra hno
        push_neg at hno
        apply hmin
        intro d
        induction d using Nat.recOnMul with
        | zero => intro h; exact absurd (zero_dvd_iff.mp h) hn.ne'
        | one => intro _; simp
        | prime q hq =>
          intro hqn
          rcases hpm q hqn with h | h
          · exact h
          · exact absurd h (hno q hq hqn)
        | mul a b iha ihb =>
          intro hab
          rw [Nat.cast_mul, mul_pow, iha (dvd_of_mul_right_dvd hab),
            ihb (dvd_of_mul_left_dvd hab), one_mul]
      obtain ⟨q, hq, hqn, hq1⟩ := hexq
      have hne : (1 : ZMod r) ≠ -1 := fun h => ZMod.neg_one_ne_one h.symm
      refine contra q (fun d => (d : ZMod r) ^ (2 ^ t') = -1) hq hqn ?_ ?_ ?_
      · intro d hd hqd
        simp only [Nat.cast_mul, mul_pow, hq1]
        rcases hpm d hd with h | h
        · rw [h]
          simp [hne]
        · rw [h]
          simp [hne]
      · intro d d' h
        have h1 : (d : ZMod r) = (d' : ZMod r) := (ZMod.natCast_eq_natCast_iff' d d' r).mpr h
        simp only [h1]
      · simp only [Nat.cast_one, one_pow]
        exact hne

