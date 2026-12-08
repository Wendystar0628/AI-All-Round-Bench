import Mathlib.FieldTheory.Finite.Basic
import Mathlib.LinearAlgebra.Lagrange
import Mathlib.Data.Set.Card
import Mathlib.Algebra.Polynomial.Degree.SmallDegree
import Mathlib.Algebra.Polynomial.Roots
import Mathlib.Data.Nat.Prime.Factorial
import Mathlib.Tactic

open Polynomial Finset

/-- Sum of the values of a polynomial of degree `< p` over `ZMod p`. -/
lemma sum_eval_zmod (p : ℕ) [Fact p.Prime] (G : (ZMod p)[X]) (hG : G.natDegree < p) :
    ∑ x : ZMod p, G.eval x = - G.coeff (p - 1) := by
  classical
  have hpp : p.Prime := Fact.out
  have h1 : ∀ x : ZMod p, G.eval x = ∑ i ∈ range p, G.coeff i * x ^ i :=
    fun x => eval_eq_sum_range' hG x
  simp_rw [h1]
  rw [Finset.sum_comm]
  have h2 : ∀ i ∈ range p, ∑ x : ZMod p, G.coeff i * x ^ i =
      if i = p - 1 then - G.coeff (p - 1) else 0 := by
    intro i hi
    rw [← Finset.mul_sum]
    split_ifs with h
    · subst h
      have h3 : ∑ x : ZMod p, x ^ (p - 1) = -1 := by
        have h4 : ∀ x : ZMod p, x ^ (p - 1) = if x = 0 then 0 else 1 := by
          intro x
          split_ifs with hx
          · rw [hx, zero_pow]
            have := hpp.two_le
            omega
          · exact ZMod.pow_card_sub_one_eq_one hx
        simp_rw [h4]
        rw [Finset.sum_ite, Finset.sum_const_zero, zero_add, Finset.sum_const, nsmul_eq_mul,
          mul_one]
        have h5 : (Finset.univ.filter (fun x : ZMod p => ¬ x = 0)).card = p - 1 := by
          rw [Finset.filter_ne' Finset.univ (0 : ZMod p), Finset.card_erase_of_mem (Finset.mem_univ _),
            Finset.card_univ, ZMod.card]
        rw [h5, Nat.cast_sub hpp.one_le]
        simp
      rw [h3]
      ring
    · have hi' : i < p - 1 := by
        have := Finset.mem_range.mp hi
        omega
      rw [FiniteField.sum_pow_lt_card_sub_one (ZMod p) i (by rw [ZMod.card]; exact hi'), mul_zero]
  rw [Finset.sum_congr rfl h2]
  rw [Finset.sum_ite_eq' (range p) (p - 1)]
  rw [if_pos]
  rw [Finset.mem_range]
  have := hpp.two_le
  omega

theorem problem2 (p : ℕ) [Fact p.Prime] (hp : 2 < p)
    (f : ZMod p → ZMod p)
    (hf : ¬ ∃ a b : ZMod p, ∀ x, f x = a * x + b) :
    p + 3 ≤ 2 * Set.ncard {m : ZMod p |
      ∃ x y : ZMod p, x ≠ y ∧ f x - f y = m * (x - y)} := by
  classical
  by_contra hcon
  push_neg at hcon
  set D : Set (ZMod p) :=
    {m : ZMod p | ∃ x y : ZMod p, x ≠ y ∧ f x - f y = m * (x - y)} with hD
  have hpp : p.Prime := Fact.out
  obtain ⟨h, hh⟩ : ∃ h, p = 2 * h + 1 := by
    rcases hpp.eq_two_or_odd' with h2 | hodd
    · omega
    · obtain ⟨h, hh⟩ := hodd; exact ⟨h, hh⟩
  have hh1 : 1 ≤ h := by omega
  -- the non-directions
  let T : Finset (ZMod p) := Finset.univ.filter (fun m => m ∉ D)
  have hT : h ≤ T.card := by
    have h1 : (Dᶜ).ncard = T.card := by
      rw [← Set.ncard_coe_finset]
      congr 1; ext m; simp [T]
    have h2 : D.ncard + (Dᶜ).ncard = p := by
      rw [Set.ncard_add_ncard_compl, Nat.card_eq_fintype_card, ZMod.card]
    omega
  -- vanishing of mixed power sums
  have hA : ∀ k, k ≤ h → ∀ i, i < k → ∑ x : ZMod p, x ^ i * f x ^ (k - i) = 0 := by
    intro k hk i hi
    have hkp : k < p - 1 := by omega
    set c : ℕ → ZMod p := fun i =>
      (-1) ^ i * (k.choose i : ZMod p) * ∑ x : ZMod p, x ^ i * f x ^ (k - i) with hc
    set R : (ZMod p)[X] := ∑ i ∈ range k, C (c i) * X ^ i with hR
    have hcoef : ∀ n, R.coeff n = if n < k then c n else 0 := by
      intro n
      rw [hR, finset_sum_coeff]
      simp only [coeff_C_mul, coeff_X_pow]
      simp only [mul_ite, mul_one, mul_zero]
      rw [Finset.sum_ite_eq (range k) n]
      simp [Finset.mem_range]
    have hroots : ∀ m ∈ T, R.eval m = 0 := by
      intro m hm
      have hmD : m ∉ D := (Finset.mem_filter.mp hm).2
      have hinj : Function.Injective (fun x => f x - m * x) := by
        intro x y hxy
        by_contra hne
        apply hmD
        refine ⟨x, y, hne, ?_⟩
        simp only at hxy
        linear_combination hxy
      have hbij : Function.Bijective (fun x => f x - m * x) :=
        Finite.injective_iff_bijective.mp hinj
      have h1 : ∑ x : ZMod p, (f x - m * x) ^ k = 0 := by
        rw [hbij.sum_comp (fun y => y ^ k)]
        exact FiniteField.sum_pow_lt_card_sub_one (ZMod p) k (by rw [ZMod.card]; exact hkp)
      have h2 : ∀ x : ZMod p, (f x - m * x) ^ k =
          ∑ i ∈ range (k + 1), (-m) ^ i * x ^ i * f x ^ (k - i) * (k.choose i : ZMod p) := by
        intro x
        have : f x - m * x = (-m * x) + f x := by ring
        rw [this, add_pow]
        refine Finset.sum_congr rfl fun i _ => ?_
        rw [mul_pow]
      simp_rw [h2] at h1
      rw [Finset.sum_comm, Finset.sum_range_succ] at h1
      have h3 : ∑ x : ZMod p, (-m) ^ k * x ^ k * f x ^ (k - k) * (k.choose k : ZMod p) = 0 := by
        simp only [Nat.sub_self, pow_zero, mul_one, Nat.choose_self, Nat.cast_one]
        rw [← Finset.mul_sum,
          FiniteField.sum_pow_lt_card_sub_one (ZMod p) k (by rw [ZMod.card]; exact hkp), mul_zero]
      rw [h3, add_zero] at h1
      rw [hR, eval_finsetSum, ← h1]
      refine Finset.sum_congr rfl fun i _ => ?_
      simp only [eval_mul, eval_C, eval_pow, eval_X, hc]
      rw [Finset.mul_sum, Finset.sum_mul]
      refine Finset.sum_congr rfl fun x _ => ?_
      rw [neg_pow m i]
      ring
    have hR0 : R = 0 := by
      apply Polynomial.eq_zero_of_natDegree_lt_card_of_eval_eq_zero' R T hroots
      have hdeg : R.natDegree ≤ k - 1 := by
        rw [natDegree_le_iff_coeff_eq_zero]
        intro N hN
        rw [hcoef N, if_neg]
        omega
      omega
    have hci := hcoef i
    rw [hR0, coeff_zero, if_pos hi] at hci
    have hch : (k.choose i : ZMod p) ≠ 0 := by
      rw [Ne, ZMod.natCast_eq_zero_iff]
      intro hdvd
      have h1 : k.choose i ∣ k.factorial := by
        rw [← Nat.choose_mul_factorial_mul_factorial hi.le, mul_assoc]
        exact dvd_mul_right _ _
      have h2 := (Nat.Prime.dvd_factorial hpp).mp (hdvd.trans h1)
      omega
    have hneg : ((-1 : ZMod p)) ^ i ≠ 0 := pow_ne_zero _ (neg_ne_zero.mpr one_ne_zero)
    have := hci.symm
    simp only [hc] at this
    rcases mul_eq_zero.mp this with h1 | h1
    · rcases mul_eq_zero.mp h1 with h2 | h2
      · exact absurd h2 hneg
      · exact absurd h2 hch
    · exact h1
  -- the interpolating polynomial
  set F : (ZMod p)[X] := Lagrange.interpolate Finset.univ id f with hF
  have hinjid : Set.InjOn (id : ZMod p → ZMod p) (Finset.univ : Finset (ZMod p)) :=
    Function.injective_id.injOn
  have hFeval : ∀ x, F.eval x = f x := fun x =>
    Lagrange.eval_interpolate_at_node (v := id) f hinjid (Finset.mem_univ x)
  have hFdeg : F.degree < p := by
    have := Lagrange.degree_interpolate_lt (v := id) f hinjid
    rw [Finset.card_univ, ZMod.card] at this
    exact this
  -- key: if i + j * d = p - 1 with j ≥ 1 and i + j ≤ h then contradiction
  have key : ∀ i j, 1 ≤ j → i + j ≤ h → F ≠ 0 → i + j * F.natDegree = p - 1 → False := by
    intro i j hj hij hF0 hdeg
    have hlc : F.leadingCoeff ≠ 0 := leadingCoeff_ne_zero.mpr hF0
    have hG0 : X ^ i * F ^ j ≠ 0 := mul_ne_zero (pow_ne_zero _ X_ne_zero) (pow_ne_zero _ hF0)
    have hnd : (X ^ i * F ^ j).natDegree = p - 1 := by
      rw [natDegree_mul (pow_ne_zero _ X_ne_zero) (pow_ne_zero _ hF0), natDegree_X_pow,
        natDegree_pow, hdeg]
    have hsum := sum_eval_zmod p (X ^ i * F ^ j) (by rw [hnd]; omega)
    have hcoeff : (X ^ i * F ^ j).coeff (p - 1) = F.leadingCoeff ^ j := by
      rw [← hnd, coeff_natDegree, leadingCoeff_mul, leadingCoeff_X_pow, one_mul,
        leadingCoeff_pow]
    rw [hcoeff] at hsum
    have hzero : ∑ x : ZMod p, (X ^ i * F ^ j).eval x = 0 := by
      have := hA (i + j) hij i (by omega)
      rw [← this]
      refine Finset.sum_congr rfl fun x _ => ?_
      simp only [eval_mul, eval_pow, eval_X, hFeval]
      congr 2
      omega
    rw [hzero] at hsum
    exact pow_ne_zero j hlc (neg_eq_zero.mp hsum.symm)
  -- degree at most one
  have hd1 : F.natDegree ≤ 1 := by
    by_contra hd
    push_neg at hd
    have hF0 : F ≠ 0 := by
      intro h0
      rw [h0, natDegree_zero] at hd
      omega
    have hdlt : F.natDegree < p := by
      have := (natDegree_lt_iff_degree_lt hF0).mpr hFdeg
      exact this
    set d := F.natDegree with hdd
    by_cases hdh : h < d
    · -- large degree
      exact key (p - 1 - d) 1 le_rfl (by omega) hF0 (by omega)
    · push_neg at hdh
      have hdm := Nat.div_add_mod (p - 1) d
      have hmod : (p - 1) % d < d := Nat.mod_lt _ (by omega)
      have hp1 : p - 1 = 2 * h := by omega
      set a := (p - 1) / d with haa
      set b := (p - 1) % d with hbb
      have ha2 : 2 ≤ a := by
        rw [haa, Nat.le_div_iff_mul_le (by omega)]
        rw [hp1]
        nlinarith
      have hab : b + a ≤ h := by
        rcases Nat.lt_or_ge d 3 with hd3 | hd3
        · have hd2 : d = 2 := by omega
          rw [hd2] at hdm hmod
          omega
        · have h1 : b ≤ a * (d - 2) := by
            have : 2 * (d - 2) ≤ a * (d - 2) := Nat.mul_le_mul_right _ ha2
            omega
          have h2 : a * (d - 2) + 2 * a = d * a := by
            have : d = (d - 2) + 2 := by omega
            conv_rhs => rw [this]
            ring
          omega
      refine key b a (by omega) hab hF0 ?_
      rw [mul_comm]
      omega
  apply hf
  refine ⟨F.coeff 1, F.coeff 0, fun x => ?_⟩
  rw [← hFeval x]
  conv_lhs => rw [eq_X_add_C_of_natDegree_le_one hd1]
  simp

