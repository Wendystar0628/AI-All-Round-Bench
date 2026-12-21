import Mathlib.FieldTheory.Finite.Basic
import Mathlib.LinearAlgebra.Lagrange
import Mathlib.Algebra.Polynomial.Roots
import Mathlib.Data.ZMod.Basic
import Mathlib.Data.Nat.Choose.Dvd

open Polynomial
open scoped Classical

private lemma sum_zmod_pow_card_sub_one (p : ℕ) [Fact p.Prime] :
    (∑ x : ZMod p, x ^ (p - 1)) = -1 := by
  have hp2 : 2 ≤ p := (Fact.out : p.Prime).two_le
  have hpnz : p - 1 ≠ 0 := by omega
  have h : ∀ x : ZMod p, x ^ (p - 1) = if x = 0 then 0 else 1 := by
    intro x
    by_cases hx : x = 0
    · subst x
      simp [zero_pow hpnz]
    · rw [ZMod.pow_card_sub_one_eq_one hx]
      simp [hx]
  rw [Finset.sum_congr rfl (fun x _ => h x)]
  rw [Finset.sum_ite, Finset.sum_const_zero, zero_add, Finset.filter_ne']
  rw [Finset.sum_const, Finset.card_erase_of_mem (Finset.mem_univ (0 : ZMod p))]
  simp only [Finset.card_univ, ZMod.card, nsmul_eq_mul, mul_one]
  rw [Nat.cast_sub (by omega : 1 ≤ p), Nat.cast_one, ZMod.natCast_self, zero_sub]

private lemma sum_zmod_pow_zero_of_pos_lt_sub_one (p : ℕ) [Fact p.Prime]
    {m : ℕ} (hm0 : 0 < m) (hmlt : m < p - 1) :
    (∑ x : ZMod p, x ^ m) = 0 := by
  have hcard : Fintype.card (ZMod p) = p := ZMod.card p
  exact FiniteField.sum_pow_lt_card_sub_one (K := ZMod p) m (by omega)

private lemma sum_zmod_pow_lt_two_mul_sub_one (p : ℕ) [Fact p.Prime]
    {m : ℕ} (hm : m < 2 * (p - 1)) :
    (∑ x : ZMod p, x ^ m) =
      if m = 0 then 0 else if m = p - 1 then -1 else 0 := by
  have hp : p.Prime := Fact.out
  have hp2 : 2 ≤ p := hp.two_le
  have hpne : p - 1 ≠ 0 := by omega
  by_cases hm0 : m = 0
  · subst m
    simp [ZMod.card]
  · by_cases hmk : m = p - 1
    · subst m
      simp [sum_zmod_pow_card_sub_one p, hpne]
    · have hmpos : 0 < m := Nat.pos_of_ne_zero hm0
      by_cases hlt : m < p - 1
      · have hz := sum_zmod_pow_zero_of_pos_lt_sub_one p hmpos hlt
        simp [hm0, hmk, hz]
      · have hgt : p - 1 < m := by omega
        -- reduce m modulo p - 1 to a positive exponent r < p - 1
        have hsubpos : 0 < p - 1 := by omega
        let r := m % (p - 1)
        have hrlt : r < p - 1 := Nat.mod_lt _ hsubpos
        have hrpos : 0 < r := by
          by_contra hrz
          have hr0 : r = 0 := by omega
          have hdvd : (p - 1) ∣ m := Nat.dvd_of_mod_eq_zero hr0
          have hle := Nat.le_of_dvd hmpos hdvd
          -- hm < 2 * (p - 1), so only possibility m = p - 1
          obtain ⟨k, rfl⟩ := hdvd
          have hklt : k < 2 := by
            have hmul : k * (p - 1) < 2 * (p - 1) := by
              simpa [Nat.mul_comm] using hm
            exact (Nat.mul_lt_mul_right hsubpos).mp hmul
          have hk0 : k ≠ 0 := by
            intro hk0
            subst k
            simp at hmpos
          have hk1 : k ≠ 1 := by
            intro hk1
            subst k
            simp at hmk
          omega
        have hpow_eq : ∀ x : ZMod p, x ^ m = x ^ r := by
          intro x
          by_cases hx : x = 0
          · subst x
            simp [zero_pow (by omega : m ≠ 0), zero_pow (by omega : r ≠ 0)]
          · have hFerm := ZMod.pow_card_sub_one_eq_one hx
            have hdivmod : m = (m / (p - 1)) * (p - 1) + r := by
              dsimp [r]
              rw [mul_comm]
              exact (Nat.div_add_mod m (p - 1)).symm
            have hpow_part : x ^ ((m / (p - 1)) * (p - 1)) = 1 := by
              rw [mul_comm (m / (p - 1)) (p - 1), pow_mul, hFerm, one_pow]
            rw [hdivmod, pow_add, hpow_part, one_mul]
        have hsum_eq : (∑ x : ZMod p, x ^ m) = ∑ x : ZMod p, x ^ r :=
          Finset.sum_congr rfl (fun x _ => hpow_eq x)
        rw [hsum_eq, sum_zmod_pow_zero_of_pos_lt_sub_one p hrpos hrlt]
        simp [hm0, hmk]

private lemma coeff_linear_sub_pow (p : ℕ) [Fact p.Prime] (a b : ZMod p)
    {k l : ℕ} (hl : l ≤ k) :
    (((Polynomial.C a - Polynomial.X * Polynomial.C b) ^ k).coeff l) =
      (-1) ^ l * (Nat.choose k l : ZMod p) * a ^ (k - l) * b ^ l := by
  rcases Nat.eq_zero_or_pos l with rfl | hlpos
  · -- coefficient of X^0 is the evaluation at zero
    rw [Polynomial.coeff_zero_eq_eval_zero]
    simp [Polynomial.eval_pow]
  · by_cases hb : b = 0
    · subst b
      have hpoly : (Polynomial.C a - Polynomial.X * Polynomial.C (0 : ZMod p)) =
          Polynomial.C a := by simp
      rw [hpoly]
      rw [show (Polynomial.C a : (ZMod p)[X]) ^ k = Polynomial.C (a ^ k) from
        (Polynomial.C_pow).symm]
      rw [Polynomial.coeff_C]
      simp [Nat.ne_of_gt hlpos]
    · have hcb : Polynomial.C b * Polynomial.C (-a / b) = -Polynomial.C a := by
        rw [← Polynomial.C_mul, ← Polynomial.C_neg]
        congr 1
        field_simp [hb]
      have hfac : (Polynomial.C a - Polynomial.X * Polynomial.C b) =
          (-Polynomial.C b) * (Polynomial.X + Polynomial.C (-a / b)) := by
        calc
          Polynomial.C a - Polynomial.X * Polynomial.C b
              = (-Polynomial.C b) * Polynomial.X + Polynomial.C a := by ring
          _ = (-Polynomial.C b) * Polynomial.X +
                (-(Polynomial.C b * Polynomial.C (-a / b))) := by rw [hcb]; ring
          _ = (-Polynomial.C b) * (Polynomial.X + Polynomial.C (-a / b)) := by ring
      rw [hfac, mul_pow]
      have hconst : (-Polynomial.C b : (ZMod p)[X]) ^ k =
          Polynomial.C ((-b) ^ k) := by
        rw [← Polynomial.C_neg, ← Polynomial.C_pow]
      rw [hconst, Polynomial.coeff_C_mul, Polynomial.coeff_X_add_C_pow]
      have hnegpow : (-b : ZMod p) ^ k =
          (-b) ^ (k - l) * (-b) ^ l := by
        rw [← pow_add, Nat.sub_add_cancel hl]
      rw [hnegpow]
      have hbneg : (-b : ZMod p) = -1 * b := by ring
      have haneg : (-a / b : ZMod p) = -1 * (a / b) := by ring
      rw [hbneg, haneg, mul_pow, mul_pow, mul_pow]
      ring_nf
      have hsign : (-1 : ZMod p) ^ ((k - l) * 2) = 1 := by
        exact Even.neg_one_pow ⟨k - l, by omega⟩
      rw [hsign, mul_one]
      have hcancel : b ^ (k - l) * b⁻¹ ^ (k - l) = 1 := by
        rw [← mul_pow, mul_inv_cancel₀ hb, one_pow]
      calc
        b ^ (k - l) * b ^ l * a ^ (k - l) * b⁻¹ ^ (k - l) *
            (Nat.choose k l : ZMod p) * (-1) ^ l
            = (b ^ l * a ^ (k - l) * (Nat.choose k l : ZMod p) * (-1) ^ l) *
                (b ^ (k - l) * b⁻¹ ^ (k - l)) := by ring
        _ = b ^ l * a ^ (k - l) * (Nat.choose k l : ZMod p) * (-1) ^ l := by
              rw [hcancel, mul_one]

private lemma sum_eval_mul_pow (p : ℕ) [Fact p.Prime]
    (F : (ZMod p)[X]) (hF : F.natDegree < p)
    {l : ℕ} (hl : l < p - 1) :
    (∑ x : ZMod p, F.eval x * x ^ l) = - F.coeff (p - 1 - l) := by
  have hp : p.Prime := Fact.out
  have hp2 : 2 ≤ p := hp.two_le
  have hpne : p - 1 ≠ 0 := by omega
  have hsum_rewrite :
      (∑ x : ZMod p, F.eval x * x ^ l) =
        ∑ i ∈ Finset.range p,
          F.coeff i * (∑ x : ZMod p, x ^ (i + l)) := by
    calc
      ∑ x : ZMod p, F.eval x * x ^ l
          = ∑ x : ZMod p,
              ∑ i ∈ Finset.range p, F.coeff i * x ^ (i + l) := by
            apply Finset.sum_congr rfl
            intro x hx
            rw [Polynomial.eval_eq_sum_range' hF x, Finset.sum_mul]
            apply Finset.sum_congr rfl
            intro i hi
            rw [mul_assoc, ← pow_add]
      _ = ∑ i ∈ Finset.range p,
            ∑ x : ZMod p, F.coeff i * x ^ (i + l) := Finset.sum_comm
      _ = ∑ i ∈ Finset.range p,
            F.coeff i * (∑ x : ZMod p, x ^ (i + l)) := by
            apply Finset.sum_congr rfl
            intro i hi
            rw [Finset.mul_sum]
  rw [hsum_rewrite]
  let i0 := p - 1 - l
  have hi0_lt : i0 < p := by dsimp [i0]; omega
  have hi0_sum : i0 + l = p - 1 := by dsimp [i0]; omega
  rw [Finset.sum_eq_single i0]
  · have hsum_pow : (∑ x : ZMod p, x ^ (i0 + l)) = -1 := by
      rw [sum_zmod_pow_lt_two_mul_sub_one p (by omega)]
      simp [hi0_sum, hpne]
    rw [hsum_pow]
    ring
  · intro i hi hne
    have hilt : i < p := Finset.mem_range.mp hi
    have hlt2 : i + l < 2 * (p - 1) := by omega
    rw [sum_zmod_pow_lt_two_mul_sub_one p hlt2]
    have hne_p : i + l ≠ p - 1 := by
      intro heq
      apply hne
      dsimp [i0]
      omega
    by_cases hzero : i + l = 0
    · simp [hzero]
    · simp [hzero, hne_p]
  · intro hmem
    exact (hmem (Finset.mem_range.mpr hi0_lt)).elim

-- main placeholder
open Polynomial in
theorem problem2 (p : ℕ) [Fact p.Prime] (hp : 2 < p)
    (f : ZMod p → ZMod p)
    (hf : ¬ ∃ a b : ZMod p, ∀ x, f x = a * x + b) :
    p + 3 ≤ 2 * Set.ncard {m : ZMod p |
      ∃ x y : ZMod p, x ≠ y ∧ f x - f y = m * (x - y)} := by
  classical
  have hp_nat : p.Prime := Fact.out
  have hpodd : Odd p := hp_nat.odd_of_ne_two (by omega)
  rcases hpodd with ⟨q, hpq⟩
  have hqpos : 0 < q := by omega
  let prop : ZMod p → Prop := fun m =>
    ∃ x y : ZMod p, x ≠ y ∧ f x - f y = m * (x - y)
  let D : Finset (ZMod p) := Finset.univ.filter prop
  let P : Finset (ZMod p) := Finset.univ.filter (fun m => ¬ prop m)
  have hDncard : Set.ncard {m : ZMod p | prop m} = D.card := by
    rw [Set.ncard_eq_toFinset_card']
    congr 1
    ext m
    simp [D]
  rw [hDncard]
  by_contra hgoal
  have hDle : D.card ≤ q + 1 := by omega
  have hpart := Finset.card_filter_add_card_filter_not
    (s := (Finset.univ : Finset (ZMod p))) (p := prop)
  have hpart' : D.card + P.card = p := by
    simpa [D, P, ZMod.card] using hpart
  have hPcard : P.card = p - D.card := by omega
  have hPge : q ≤ P.card := by omega
  let S : ℕ → Polynomial (ZMod p) := fun k =>
    ∑ x : ZMod p, (Polynomial.C (f x) - Polynomial.X * Polynomial.C x) ^ k
  have hS_zero : ∀ k, 1 ≤ k → k ≤ q → S k = 0 := by
    intro k hk1 hkq
    have hS_eval : ∀ m ∈ P, (S k).eval m = 0 := by
      intro m hmP
      have hnotprop : ¬ prop m := (Finset.mem_filter.mp hmP).2
      have hinj : Function.Injective (fun x : ZMod p => f x - m * x) := by
        intro x y hxy
        by_contra hne
        apply hnotprop
        refine ⟨x, y, hne, ?_⟩
        have hlin : f x - f y = m * x - m * y := by
          linear_combination hxy
        rw [hlin, mul_sub]
      have hsum_zero : (∑ x : ZMod p, (f x - m * x) ^ k) = 0 := by
        have hbij : Function.Bijective (fun x : ZMod p => f x - m * x) :=
          hinj.bijective_of_finite
        have hsum_eq := Fintype.sum_bijective
          (fun x : ZMod p => f x - m * x) hbij
          (fun x : ZMod p => (f x - m * x) ^ k)
          (fun y : ZMod p => y ^ k) (by intro x; rfl)
        rw [hsum_eq]
        exact sum_zmod_pow_zero_of_pos_lt_sub_one p hk1 (by omega)
      have hevalS : (S k).eval m = ∑ x : ZMod p, (f x - m * x) ^ k := by
        dsimp [S]
        rw [Polynomial.eval_finsetSum]
        apply Finset.sum_congr rfl
        intro x hx
        rw [Polynomial.eval_pow]
        congr 1
        simp
        ring
      rw [hevalS]
      exact hsum_zero
    have hS_coeff : (S k).coeff k = 0 := by
      dsimp [S]
      rw [Polynomial.finsetSum_coeff]
      have hterm : ∀ x : ZMod p,
          (((Polynomial.C (f x) - Polynomial.X * Polynomial.C x) ^ k).coeff k) =
            (-1) ^ k * x ^ k := by
        intro x
        have h := coeff_linear_sub_pow p (f x) x (k := k) (l := k) (le_refl k)
        simpa using h
      rw [Finset.sum_congr rfl (fun x _ => hterm x)]
      have hsumx : (∑ x : ZMod p, x ^ k) = 0 :=
        sum_zmod_pow_zero_of_pos_lt_sub_one p hk1 (by omega)
      calc
        ∑ x : ZMod p, (-1) ^ k * x ^ k
            = (-1) ^ k * ∑ x : ZMod p, x ^ k := by
              rw [Finset.mul_sum]
        _ = 0 := by rw [hsumx, mul_zero]
    have hS_deg_le : (S k).natDegree ≤ k := by
      dsimp [S]
      refine Polynomial.natDegree_sum_le_of_forall_le (s := Finset.univ) _ ?_
      intro x hx
      have hLdeg : (Polynomial.C (f x) - Polynomial.X * Polynomial.C x).natDegree ≤ 1 := by
        refine (Polynomial.natDegree_sub_le _ _).trans (max_le ?_ ?_)
        · simp
        · refine (Polynomial.natDegree_mul_le).trans ?_
          simp
      have hpow := Polynomial.natDegree_pow_le_of_le k hLdeg
      simpa using hpow
    have hS_deg_lt : (S k).natDegree < k := by
      by_cases hzero : S k = 0
      · simp [hzero]
        omega
      · have hne : (S k).natDegree ≠ k := by
          intro hdeg
          have hlc : (S k).leadingCoeff = (S k).coeff k := by
            rw [Polynomial.leadingCoeff, hdeg]
          rw [hS_coeff] at hlc
          exact (Polynomial.leadingCoeff_ne_zero.mpr hzero) hlc
        omega
    apply Polynomial.eq_zero_of_natDegree_lt_card_of_eval_eq_zero' (S k) P hS_eval
    omega
  have hmoment : ∀ j l : ℕ, 1 ≤ j → j + l ≤ q →
      (∑ x : ZMod p, (f x) ^ j * x ^ l) = 0 := by
    intro j l hj1 hjl
    let k := j + l
    have hk1 : 1 ≤ k := by dsimp [k]; omega
    have hkq : k ≤ q := hjl
    have hSk : S k = 0 := hS_zero k hk1 hkq
    have hcoeff0 : (S k).coeff l = 0 := by rw [hSk]; simp
    have hcoeff_formula : (S k).coeff l =
        (-1) ^ l * (Nat.choose k l : ZMod p) *
          (∑ x : ZMod p, (f x) ^ j * x ^ l) := by
      dsimp [S]
      rw [Polynomial.finsetSum_coeff]
      have hterm : ∀ x : ZMod p,
          (((Polynomial.C (f x) - Polynomial.X * Polynomial.C x) ^ k).coeff l) =
            (-1) ^ l * (Nat.choose k l : ZMod p) * (f x) ^ j * x ^ l := by
        intro x
        have h := coeff_linear_sub_pow p (f x) x (k := k) (l := l) (by omega : l ≤ k)
        have hkl : k - l = j := by dsimp [k]; omega
        simpa [hkl] using h
      rw [Finset.sum_congr rfl (fun x _ => hterm x)]
      conv_rhs => rw [Finset.mul_sum]
      apply Finset.sum_congr rfl
      intro x hx
      ring
    rw [hcoeff_formula] at hcoeff0
    have hchoose_unit : IsUnit ((Nat.choose k l : ℕ) : ZMod p) := by
      have hcop : p.Coprime (Nat.choose k l) :=
        hp_nat.coprime_choose_of_lt (by omega : k < p) (by omega : l ≤ k)
      exact (ZMod.isUnit_iff_coprime (Nat.choose k l) p).mpr hcop.symm
    have hchoose_ne : (Nat.choose k l : ZMod p) ≠ 0 := hchoose_unit.ne_zero
    have hnegne : (-1 : ZMod p) ^ l ≠ 0 := pow_ne_zero _ (by norm_num)
    have hprod : ((-1 : ZMod p) ^ l * (Nat.choose k l : ZMod p)) ≠ 0 :=
      mul_ne_zero hnegne hchoose_ne
    exact (mul_eq_zero.mp hcoeff0).resolve_left hprod
  let Fpoly : Polynomial (ZMod p) :=
    Lagrange.interpolate (Finset.univ : Finset (ZMod p)) (fun x : ZMod p => x) f
  have hInjOn : Set.InjOn (fun x : ZMod p => x)
      (Finset.univ : Finset (ZMod p)) := by
    intro x hx y hy hxy
    exact hxy
  have hF_eval : ∀ x : ZMod p, Fpoly.eval x = f x := by
    intro x
    have h := Lagrange.eval_interpolate_at_node
      (s := (Finset.univ : Finset (ZMod p)))
      (v := fun x : ZMod p => x) (r := f)
      hInjOn (Finset.mem_univ x)
    simpa [Fpoly] using h
  have hF_deg_lt_p : Fpoly.natDegree < p := by
    have hdeg : Fpoly.degree <
        (((Finset.univ : Finset (ZMod p)).card : ℕ) : WithBot ℕ) :=
      Lagrange.degree_interpolate_lt
        (s := (Finset.univ : Finset (ZMod p)))
        (v := fun x : ZMod p => x) (r := f) hInjOn
    have hdeg' : Fpoly.degree < (p : WithBot ℕ) := by
      simpa [ZMod.card] using hdeg
    by_cases hzero : Fpoly = 0
    · simp [hzero]
      omega
    · exact (Polynomial.natDegree_lt_iff_degree_lt hzero).mpr hdeg'
  have hcoeff_high : ∀ l : ℕ, l < q → Fpoly.coeff (p - 1 - l) = 0 := by
    intro l hl
    have hmom := hmoment 1 l (by norm_num) (by omega)
    have hmomF : (∑ x : ZMod p, Fpoly.eval x * x ^ l) = 0 := by
      simpa [hF_eval] using hmom
    have hsum := sum_eval_mul_pow p Fpoly hF_deg_lt_p (by omega : l < p - 1)
    rw [hsum] at hmomF
    exact neg_eq_zero.mp hmomF
  have hF_deg_le_q : Fpoly.natDegree ≤ q := by
    rw [Polynomial.natDegree_le_iff_coeff_eq_zero]
    intro N hN
    by_cases hNp : p ≤ N
    · exact Polynomial.coeff_eq_zero_of_natDegree_lt
        (lt_of_lt_of_le hF_deg_lt_p hNp)
    · let l := p - 1 - N
      have hl : l < q := by dsimp [l]; omega
      have hNeq : N = p - 1 - l := by dsimp [l]; omega
      rw [hNeq]
      exact hcoeff_high l hl
  have hF_deg_le_one : Fpoly.natDegree ≤ 1 := by
    by_contra hnot
    have hd_ge2 : 2 ≤ Fpoly.natDegree := by omega
    let d := Fpoly.natDegree
    have hd_ge2' : 2 ≤ d := by simpa [d] using hd_ge2
    have hd_le_q : d ≤ q := by simpa [d] using hF_deg_le_q
    have hdm1 : 0 < d - 1 := by omega
    let j := (q + d - 2) / (d - 1)
    let l := 2 * q - j * d
    have hj_pos : 1 ≤ j := by
      dsimp [j]
      have hnum_ge : d - 1 ≤ q + d - 2 := by omega
      have hdiv : (d - 1) / (d - 1) ≤ (q + d - 2) / (d - 1) :=
        Nat.div_le_div_right (c := d - 1) hnum_ge
      have hself : (d - 1) / (d - 1) = 1 := Nat.div_self hdm1
      simpa [hself] using hdiv
    have hj_ge : q ≤ j * (d - 1) := by
      let num := q + d - 2
      have hdivmod : (d - 1) * (num / (d - 1)) + num % (d - 1) = num :=
        Nat.div_add_mod num (d - 1)
      have hrem : num % (d - 1) ≤ d - 2 := by
        have hlt := Nat.mod_lt num hdm1
        omega
      have hnum_eq : num = q + d - 2 := rfl
      have hcomm : j * (d - 1) = (d - 1) * (num / (d - 1)) := by
        dsimp [j, num]
        rw [mul_comm]
      omega
    have hj_le : j ≤ q - d + 2 := by
      dsimp [j]
      rw [Nat.div_le_iff_le_mul hdm1]
      let C := d - 2
      let e := q - d
      have hC : d = C + 2 := by dsimp [C]; omega
      have hqd : q - d = e := rfl
      have hsub1 : d - 1 = C + 1 := by dsimp [C]; omega
      have hqeq : q = C + 2 + e := by dsimp [C, e]; omega
      rw [hqd, hsub1, hqeq, hC]
      have hlhs : C + 2 + e + (C + 2) - 2 = 2 * C + e + 2 := by omega
      have hrhs : (e + 2) * (C + 1) + (C + 1) - 1 = (e + 3) * C + e + 2 := by
        have hpoly : (e + 2) * (C + 1) + (C + 1) = (e + 3) * C + e + 3 := by ring
        omega
      rw [hlhs, hrhs]
      have hmul : 2 * C ≤ (e + 3) * C :=
        Nat.mul_le_mul_right C (by omega : 2 ≤ e + 3)
      omega
    have ht_le : j * (d - 1) ≤ q + d - 2 := by
      dsimp [j]
      exact Nat.div_mul_le_self (q + d - 2) (d - 1)
    have hjd_rep : j * d = j * (d - 1) + j := by
      nth_rewrite 1 [show d = (d - 1) + 1 by omega]
      rw [Nat.mul_add, Nat.mul_one]
    have hjd_le : j * d ≤ 2 * q := by
      rw [hjd_rep]
      omega
    have hjl_eq : j + l = 2 * q - j * (d - 1) := by
      dsimp [l]
      omega
    have hjl_le : j + l ≤ q := by
      rw [hjl_eq]
      omega
    have hl_lt_pm1 : l < p - 1 := by
      have : l ≤ j + l := by omega
      omega
    have hmom := hmoment j l hj_pos hjl_le
    have hmomF : (∑ x : ZMod p, (Fpoly.eval x) ^ j * x ^ l) = 0 := by
      simpa [hF_eval] using hmom
    have hFne : Fpoly ≠ 0 := by
      intro hzero
      have hdeg0 : d = 0 := by dsimp [d]; rw [hzero, Polynomial.natDegree_zero]
      omega
    have hpj_deg : (Fpoly ^ j).natDegree = j * d := by
      simpa [d] using Polynomial.natDegree_pow Fpoly j
    have hpj_deg_lt_p : (Fpoly ^ j).natDegree < p := by
      rw [hpj_deg]
      omega
    have hsum_eval := sum_eval_mul_pow p (Fpoly ^ j) hpj_deg_lt_p hl_lt_pm1
    have hsub_eq : p - 1 - l = j * d := by
      dsimp [l]
      omega
    rw [hsub_eq] at hsum_eval
    have hcoeff_lead : (Fpoly ^ j).coeff (j * d) = Fpoly.leadingCoeff ^ j := by
      rw [← hpj_deg, Polynomial.coeff_natDegree, Polynomial.leadingCoeff_pow]
    rw [hcoeff_lead] at hsum_eval
    simp_rw [Polynomial.eval_pow] at hsum_eval
    have hlead_ne : Fpoly.leadingCoeff ^ j ≠ 0 :=
      pow_ne_zero j (Polynomial.leadingCoeff_ne_zero.mpr hFne)
    have hzero_eq : -Fpoly.leadingCoeff ^ j = 0 := by
      rw [← hsum_eval]
      exact hmomF
    exact hlead_ne (neg_eq_zero.mp hzero_eq)
  obtain ⟨a, b, hF_eq⟩ := Polynomial.exists_eq_X_add_C_of_natDegree_le_one hF_deg_le_one
  apply hf
  refine ⟨a, b, ?_⟩
  intro x
  have hx := hF_eval x
  rw [hF_eq] at hx
  simpa using hx.symm
